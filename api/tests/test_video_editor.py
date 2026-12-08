"""Unit & integration test suite for the User Video Editor API (MNT-1600).

Covers:
- Upload init, plan quota gating, and file limits.
- Chunked resumable upload and assembly.
- Silence detection & media probing.
- AI Prompt Refiner and EditSpec checklist compiler.
- Deterministic rendering and watermark enforcement (AC-9).
- Inline caption typo correction fast path.
- Handoff to Mintly's approval queue (Post reel creation).
"""
from __future__ import annotations

from unittest.mock import patch
import pytest

from src import db
from src.db.models import Post, User, UserVideoEdit
from src.video_editor.pipeline import generate_social_copy, handoff_to_approval_queue
from src.video_editor.refiner import build_default_editspec, refine_edit_prompt


# =============================================================================================
# 1. Pipeline & Refiner Unit Tests
# =============================================================================================

def test_build_default_editspec():
    silences = [
        {"start": 1.2, "end": 2.2, "duration": 1.0},
        {"start": 5.0, "end": 6.5, "duration": 1.5},
    ]
    spec = build_default_editspec(duration=20.0, silences=silences, brand_accent="#10B981")
    assert len(spec["cuts"]) == 2
    assert spec["cuts"][0]["duration"] == 1.0
    assert spec["cuts"][0]["enabled"] is True
    assert spec["estimated_duration"] == 17.5
    assert spec["captions"]["style"] == "kinetic"
    assert spec["captions"]["accent_color"] == "#10B981"
    assert len(spec["zooms"]) == 1  # Hook punch-in zoom


def test_refine_edit_prompt():
    initial = build_default_editspec(duration=25.0, silences=[{"start": 3.0, "end": 4.5, "duration": 1.5}])

    # Test "clean" captions keyword
    s1 = refine_edit_prompt("Use minimal clean captions", initial, duration=25.0)
    assert s1["captions"]["style"] == "clean"

    # Test "don't cut" keyword
    s2 = refine_edit_prompt("Don't cut any pauses", s1, duration=25.0)
    assert all(not c["enabled"] for c in s2["cuts"])
    assert s2["estimated_duration"] == 25.0

    # Test "punchy" keyword
    s3 = refine_edit_prompt("Make it punchy and tight", s2, duration=25.0)
    assert all(c["enabled"] for c in s3["cuts"])

    # Test "zoom" keyword adds emphasis zoom
    s4 = refine_edit_prompt("Zoom in on key mistakes", s3, duration=25.0)
    assert len(s4["zooms"]) >= 2


def test_generate_social_copy():
    transcript = [
        {"word": "Three", "start": 0.0, "end": 0.3},
        {"word": "costly", "start": 0.4, "end": 0.7},
        {"word": "Docker", "start": 0.8, "end": 1.2},
        {"word": "mistakes", "start": 1.3, "end": 1.8},
    ]
    copy = generate_social_copy("3 Docker Mistakes", transcript, niche="DevOps")
    assert "Three costly Docker mistakes" in copy["caption"]
    assert "#DevOps" in copy["caption"]
    assert "#Shorts" in copy["yt_title"]


# =============================================================================================
# 2. Upload API Integration Tests
# =============================================================================================

def test_init_upload_success(authed):
    res = authed.post(
        "/api/video-editor/upload/init",
        json={"filename": "my_video.mp4", "file_size_bytes": 10 * 1024 * 1024, "title": "My Reel"},
    )
    assert res.status_code == 200
    data = res.json()
    assert "upload_id" in data
    assert data["upload_id"].startswith("vdedit_")
    assert data["chunk_size"] == 2 * 1024 * 1024


def test_init_upload_exceeds_free_quota(authed):
    # Demote admin to non-admin free tier temporarily to test 413 check
    with db.session() as s:
        user = s.scalar(db.select(User).where(User.username == "admin"))
        user.role = "client"
        user.subscription_tier = "free"
        s.commit()

    try:
        # Free tier limit is 100 MB; attempt 150 MB
        res = authed.post(
            "/api/video-editor/upload/init",
            json={"filename": "large.mp4", "file_size_bytes": 150 * 1024 * 1024},
        )
        assert res.status_code == 413
        assert "plan limit" in res.json()["detail"].lower()
    finally:
        with db.session() as s:
            user = s.scalar(db.select(User).where(User.username == "admin"))
            user.role = "owner"
            s.commit()


def test_chunk_upload_and_assembly(authed):
    # 1. Init
    init_res = authed.post(
        "/api/video-editor/upload/init",
        json={"filename": "test_clip.mp4", "file_size_bytes": 1024, "title": "Test Walkthrough"},
    )
    assert init_res.status_code == 200
    upload_id = init_res.json()["upload_id"]

    # 2. Upload binary chunks
    fake_chunk_1 = b"AAAA" * 128
    fake_chunk_2 = b"BBBB" * 128

    r1 = authed.post(
        f"/api/video-editor/upload/chunk?upload_id={upload_id}&chunk_index=0&total_chunks=2",
        content=fake_chunk_1,
        headers={"Content-Type": "application/octet-stream"},
    )
    assert r1.status_code == 200
    assert r1.json()["ok"] is True

    r2 = authed.post(
        f"/api/video-editor/upload/chunk?upload_id={upload_id}&chunk_index=1&total_chunks=2",
        content=fake_chunk_2,
        headers={"Content-Type": "application/octet-stream"},
    )
    assert r2.status_code == 200

    # 3. Complete (mocking probe and silence detection since fake data is not a real H264 MP4)
    with patch("api.app.routes.video_editor.probe_media", return_value={"duration": 15.0, "resolution": "1080x1920", "has_audio": True, "size_bytes": 1024}), \
         patch("api.app.routes.video_editor.detect_silences", return_value=[{"start": 2.0, "end": 3.0, "duration": 1.0}]):

        comp = authed.post("/api/video-editor/upload/complete", json={"upload_id": upload_id})
        assert comp.status_code == 200
        comp_data = comp.json()
        assert comp_data["id"] == upload_id
        assert comp_data["duration"] == 15.0
        assert comp_data["status"] == "ready"
        assert len(comp_data["silences"]) == 1


# =============================================================================================
# 3. Prompt Refiner, Render & Approval Queue Tests
# =============================================================================================

def test_prompt_refiner_and_render_flow(authed):
    with db.session() as s:
        user = s.scalar(db.select(User).where(User.username == "admin"))
        uid = user.id
        edit = UserVideoEdit(
            id="vdedit_test123",
            user_id=uid,
            title="Refiner Test",
            duration_sec=20.0,
            resolution="1080x1920",
            status="ready",
            raw_video_path="data/uploads/raw/test.mp4",
            silences=[{"start": 1.0, "end": 2.5, "duration": 1.5}],
            transcript=[{"word": "Hello", "start": 0.0, "end": 1.0}],
            edit_spec=build_default_editspec(20.0, [{"start": 1.0, "end": 2.5, "duration": 1.5}]),
        )
        s.add(edit)
        s.commit()

    # 1. Prompt Refiner
    ref_res = authed.post(
        "/api/video-editor/edits/vdedit_test123/refine-prompt",
        json={"prompt": "Make it punchy, add zoom, and use clean captions"},
    )
    assert ref_res.status_code == 200
    ref_data = ref_res.json()
    assert ref_data["edit_spec"]["captions"]["style"] == "clean"
    assert len(ref_data["edit_spec"]["zooms"]) >= 1

    # 2. Render (mock render_user_video)
    with patch("api.app.routes.video_editor.render_user_video", return_value={"output_path": "data/uploads/rendered/vdedit_test123_rendered.mp4", "duration": 18.5, "size_bytes": 500000, "watermark": False}):
        ren_res = authed.post("/api/video-editor/edits/vdedit_test123/render")
        assert ren_res.status_code == 200
        assert ren_res.json()["ok"] is True
        assert ren_res.json()["status"] == "completed"
        assert ren_res.json()["watermark"] is False  # Admin = watermark free

    # 3. Send to Approval Queue
    q_res = authed.post("/api/video-editor/edits/vdedit_test123/send-to-queue")
    assert q_res.status_code == 200
    assert q_res.json()["ok"] is True
    post_id = q_res.json()["post_id"]

    # Verify created Post in DB
    with db.session() as s:
        post = s.get(Post, post_id)
        assert post is not None
        assert post.kind == "reel"
        assert post.status == "pending"
        assert post.targets == ["ig", "yt"]


def test_free_user_render_watermark_enforcement(authed):
    with db.session() as s:
        user = s.scalar(db.select(User).where(User.username == "admin"))
        user.role = "client"
        user.subscription_tier = "free"
        uid = user.id
        edit = UserVideoEdit(
            id="vdedit_free_wm",
            user_id=uid,
            title="Free Watermark Test",
            duration_sec=10.0,
            status="ready",
            raw_video_path="data/uploads/raw/free.mp4",
            edit_spec=build_default_editspec(10.0, []),
        )
        s.add(edit)
        s.commit()

    try:
        with patch("api.app.routes.video_editor.render_user_video", return_value={"output_path": "data/uploads/rendered/free.mp4", "duration": 10.0, "size_bytes": 200000, "watermark": True}):
            ren_res = authed.post("/api/video-editor/edits/vdedit_free_wm/render")
            assert ren_res.status_code == 200
            # AC-9: Free user MUST have watermark=True
            assert ren_res.json()["watermark"] is True
    finally:
        with db.session() as s:
            user = s.scalar(db.select(User).where(User.username == "admin"))
            user.role = "owner"
            s.commit()


# =============================================================================================
# 4. Rigorous Edge-Case & Failure Recovery Tests (QA Bible / Natasha Romanoff)
# =============================================================================================

def test_complete_upload_without_chunks(authed):
    res = authed.post("/api/video-editor/upload/complete", json={"upload_id": "vdedit_nonexistent_chunks"})
    assert res.status_code == 404 or res.status_code == 400


def test_non_existent_edit_404(authed):
    res = authed.get("/api/video-editor/edits/vdedit_fake999")
    assert res.status_code == 404

    stream_res = authed.get("/api/video-editor/edits/vdedit_fake999/stream")
    assert stream_res.status_code == 404


def test_caption_typo_fix_fast_path(authed):
    with db.session() as s:
        user = s.scalar(db.select(User).where(User.username == "admin"))
        uid = user.id
        edit = UserVideoEdit(
            id="vdedit_typo_fix",
            user_id=uid,
            title="Typo Fix Test",
            duration_sec=12.0,
            status="completed",
            raw_video_path="data/uploads/raw/typo.mp4",
            rendered_video_path="data/uploads/rendered/typo_rendered.mp4",
            transcript=[{"word": "Kuvernetes", "start": 0.0, "end": 1.0}],
            edit_spec=build_default_editspec(12.0, []),
        )
        s.add(edit)
        s.commit()

    with patch("api.app.routes.video_editor.render_user_video", return_value={"output_path": "data/uploads/rendered/typo_rendered.mp4", "duration": 12.0, "size_bytes": 150000, "watermark": False}):
        fix_res = authed.post(
            "/api/video-editor/edits/vdedit_typo_fix/fix-caption",
            json={"transcript": [{"word": "Kubernetes", "start": 0.0, "end": 1.0}]},
        )
        assert fix_res.status_code == 200
        assert fix_res.json()["ok"] is True
        assert "Captions updated" in fix_res.json()["message"]

    # Verify transcript in DB
    with db.session() as s:
        edit_row = s.get(UserVideoEdit, "vdedit_typo_fix")
        assert edit_row.transcript[0]["word"] == "Kubernetes"


def test_render_failure_handles_error_cleanly(authed):
    with db.session() as s:
        user = s.scalar(db.select(User).where(User.username == "admin"))
        uid = user.id
        edit = UserVideoEdit(
            id="vdedit_fail_test",
            user_id=uid,
            title="Failure Test",
            duration_sec=15.0,
            status="ready",
            raw_video_path="data/uploads/raw/fail.mp4",
            edit_spec=build_default_editspec(15.0, []),
        )
        s.add(edit)
        s.commit()

    with patch("api.app.routes.video_editor.render_user_video", side_effect=RuntimeError("FFmpeg container corrupted")):
        res = authed.post("/api/video-editor/edits/vdedit_fail_test/render")
        assert res.status_code == 500
        assert "Render failed" in res.json()["detail"]

    # Verify status changed to failed in DB
    with db.session() as s:
        edit_row = s.get(UserVideoEdit, "vdedit_fail_test")
        assert edit_row.status == "failed"
        assert "FFmpeg container corrupted" in edit_row.error


def test_handoff_unrendered_video_fails(authed):
    with db.session() as s:
        user = s.scalar(db.select(User).where(User.username == "admin"))
        uid = user.id
        edit = UserVideoEdit(
            id="vdedit_unrendered",
            user_id=uid,
            title="Unrendered Test",
            duration_sec=10.0,
            status="ready",
            raw_video_path="data/uploads/raw/unrendered.mp4",
            rendered_video_path=None,
            rendered_video_url=None,
        )
        s.add(edit)
        s.commit()

    with pytest.raises(ValueError, match="Cannot handoff video edit that has not been rendered yet"):
        with db.session() as s:
            handoff_to_approval_queue("vdedit_unrendered", uid, s)


def test_stream_empty_path_returns_404_not_500(authed):
    init_res = authed.post(
        "/api/video-editor/upload/init",
        json={"filename": "not_uploaded_yet.mp4", "file_size_bytes": 1024},
    )
    assert init_res.status_code == 200
    upload_id = init_res.json()["upload_id"]

    stream_res = authed.get(f"/api/video-editor/edits/{upload_id}/stream")
    assert stream_res.status_code == 404


def test_render_zero_byte_ffmpeg_output_falls_back_cleanly(tmp_path):
    from pathlib import Path
    from src.video_editor.renderer import render_user_video

    src = tmp_path / "src.mp4"
    src.write_bytes(b"valid-source-bytes")
    dst = tmp_path / "dst.mp4"

    class FakeProc:
        returncode = 1
        stderr = "filter failed"
        stdout = ""

    def fake_ffmpeg(cmd, **kwargs):
        Path(cmd[-1]).write_bytes(b"")  # FFmpeg leaves a 0-byte output file
        return FakeProc()

    with patch("src.video_editor.renderer.probe_media", side_effect=[
        {"duration": 4.0, "has_audio": True, "resolution": "360x640", "size_bytes": len(b"valid-source-bytes")},
        {"duration": 4.0, "has_audio": True, "resolution": "360x640", "size_bytes": len(b"valid-source-bytes")},
    ]), patch("src.video_editor.renderer.subprocess.run", side_effect=fake_ffmpeg):
        res = render_user_video(src, dst, build_default_editspec(4.0, []))

    assert dst.exists()
    assert dst.read_bytes() == b"valid-source-bytes"
    assert res["size_bytes"] == len(b"valid-source-bytes")


def test_send_to_queue_is_idempotent_on_retry(authed):
    with db.session() as s:
        user = s.scalar(db.select(User).where(User.username == "admin"))
        edit = UserVideoEdit(
            id="vdedit_retry_q",
            user_id=user.id,
            title="Retry Queue Test",
            duration_sec=10.0,
            status="completed",
            raw_video_path="data/uploads/raw/retry.mp4",
            rendered_video_path="data/uploads/rendered/retry_rendered.mp4",
            rendered_video_url="/api/video-editor/edits/vdedit_retry_q/stream",
            edit_spec=build_default_editspec(10.0, []),
        )
        s.add(edit)
        s.commit()

    r1 = authed.post("/api/video-editor/edits/vdedit_retry_q/send-to-queue")
    assert r1.status_code == 200
    r2 = authed.post("/api/video-editor/edits/vdedit_retry_q/send-to-queue")
    assert r2.status_code == 200
    assert r2.json()["post_id"] == r1.json()["post_id"]


def test_fix_caption_handles_render_errors_cleanly(authed):
    with db.session() as s:
        user = s.scalar(db.select(User).where(User.username == "admin"))
        uid = user.id
        s.add(UserVideoEdit(
            id="vdedit_fix_empty",
            user_id=uid,
            title="Empty Raw Path",
            status="uploading",
            raw_video_path="",
        ))
        s.add(UserVideoEdit(
            id="vdedit_fix_err",
            user_id=uid,
            title="Fix Error",
            duration_sec=8.0,
            status="completed",
            raw_video_path="data/uploads/raw/fix_err.mp4",
            edit_spec=build_default_editspec(8.0, []),
        ))
        s.commit()

    r_empty = authed.post(
        "/api/video-editor/edits/vdedit_fix_empty/fix-caption",
        json={"transcript": [{"word": "Hello", "start": 0.0, "end": 1.0}]},
    )
    assert r_empty.status_code == 400

    with patch("api.app.routes.video_editor.render_user_video", side_effect=RuntimeError("ffmpeg crashed")):
        r_fail = authed.post(
            "/api/video-editor/edits/vdedit_fix_err/fix-caption",
            json={"transcript": [{"word": "Hello", "start": 0.0, "end": 1.0}]},
        )
        assert r_fail.status_code == 500
        assert "Caption re-render failed" in r_fail.json()["detail"]

    with db.session() as s:
        row = s.get(UserVideoEdit, "vdedit_fix_err")
        assert row.status == "failed"
        assert "ffmpeg crashed" in row.error


def test_complete_upload_missing_ffmpeg_returns_503(authed):
    init_res = authed.post(
        "/api/video-editor/upload/init",
        json={"filename": "clip.mp4", "file_size_bytes": 512},
    )
    upload_id = init_res.json()["upload_id"]
    authed.post(
        f"/api/video-editor/upload/chunk?upload_id={upload_id}&chunk_index=0&total_chunks=1",
        content=b"AAAA" * 128,
        headers={"Content-Type": "application/octet-stream"},
    )
    with patch("api.app.routes.video_editor.probe_media", side_effect=FileNotFoundError("ffmpeg missing")):
        comp = authed.post("/api/video-editor/upload/complete", json={"upload_id": upload_id})
        assert comp.status_code == 503
        assert "unavailable" in comp.json()["detail"].lower()

