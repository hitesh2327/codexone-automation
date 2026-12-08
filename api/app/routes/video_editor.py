"""Video Editor API endpoints for user-recorded videos (MNT-1600).

Supports chunked resumable uploads, silence analysis, AI prompt refiner,
deterministic rendering, and handoff to the Mintly approval queue.
"""
from __future__ import annotations

import logging
import os
import shutil
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from api.app.deps import CurrentUser, current_user
from src import db
from src.db.models import User, UserVideoEdit
from src.video_editor.pipeline import handoff_to_approval_queue
from src.video_editor.refiner import build_default_editspec, refine_edit_prompt
from src.video_editor.renderer import render_user_video
from src.video_editor.silence import detect_silences, probe_media

log = logging.getLogger("codexone.api.video_editor")
router = APIRouter(prefix="/video-editor", tags=["video-editor"])

UPLOAD_ROOT = Path("data/uploads")
TEMP_DIR = UPLOAD_ROOT / "temp"
RAW_DIR = UPLOAD_ROOT / "raw"
RENDER_DIR = UPLOAD_ROOT / "rendered"

for d in (UPLOAD_ROOT, TEMP_DIR, RAW_DIR, RENDER_DIR):
    d.mkdir(parents=True, exist_ok=True)


CHUNK_SIZE_BYTES = 2 * 1024 * 1024  # 2 MiB: keeps base64 Lambda payloads < 6 MB


class InitUploadRequest(BaseModel):
    filename: str
    file_size_bytes: int
    title: str | None = None


class RefinePromptRequest(BaseModel):
    prompt: str


class RenderRequest(BaseModel):
    edit_spec: dict[str, Any] | None = None


class CaptionFixRequest(BaseModel):
    transcript: list[dict[str, Any]]


def _is_paid_subscriber(user: User) -> bool:
    """Check if user is on active paid tier or is admin."""
    if user.role in ("admin", "owner"):
        return True
    return bool(user.subscription_status in ("active", "trialing") and user.subscription_tier not in ("free", "", None))


@router.post("/upload/init")
def init_upload(payload: InitUploadRequest, cu: CurrentUser = Depends(current_user)) -> dict:
    """Initialize a chunked upload session and validate user limits."""
    # Quota check: max file size based on tier
    with db.session() as s:
        user = s.get(User, cu.id)
        if not user:
            raise HTTPException(404, "User not found")

        is_paid = _is_paid_subscriber(user)
        max_size = 500 * 1024 * 1024 if is_paid else 100 * 1024 * 1024

        if payload.file_size_bytes > max_size:
            limit_mb = max_size // (1024 * 1024)
            raise HTTPException(413, f"File exceeds your plan limit of {limit_mb} MB. Upgrade to upload larger clips.")

        upload_id = f"vdedit_{uuid.uuid4().hex[:16]}"
        edit = UserVideoEdit(
            id=upload_id,
            user_id=cu.id,
            title=payload.title or Path(payload.filename).stem or "Untitled video",
            raw_filename=payload.filename,
            file_size_bytes=payload.file_size_bytes,
            status="uploading",
        )
        s.add(edit)
        s.commit()

    chunk_dir = TEMP_DIR / upload_id
    chunk_dir.mkdir(parents=True, exist_ok=True)

    return {
        "upload_id": upload_id,
        "chunk_size": CHUNK_SIZE_BYTES,
        "max_size_bytes": max_size,
    }


class CompleteUploadRequest(BaseModel):
    upload_id: str


@router.post("/upload/chunk")
async def upload_chunk(
    request: Request,
    upload_id: str,
    chunk_index: int,
    total_chunks: int = 1,
    cu: CurrentUser = Depends(current_user),
) -> dict:
    """Save an individual 5MB binary chunk directly from request body."""
    with db.session() as s:
        edit = s.scalar(select(UserVideoEdit).where(UserVideoEdit.id == upload_id, UserVideoEdit.user_id == cu.id))
        if not edit:
            raise HTTPException(404, "Upload session not found")

    if chunk_index < 0 or chunk_index >= 1000:
        raise HTTPException(400, "Invalid chunk index")

    chunk_dir = TEMP_DIR / upload_id
    chunk_dir.mkdir(parents=True, exist_ok=True)
    chunk_path = chunk_dir / f"chunk_{chunk_index:05d}"

    content = await request.body()
    if not content:
        raise HTTPException(400, "Empty chunk received")
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(413, "Chunk exceeds maximum 10 MB limit")
    chunk_path.write_bytes(content)

    return {
        "ok": True,
        "chunk_index": chunk_index,
        "received_bytes": len(content),
    }


@router.post("/upload/complete")
def complete_upload(payload: CompleteUploadRequest, cu: CurrentUser = Depends(current_user)) -> dict:
    """Assemble all chunks, validate media container, run silence detection & compile EditSpec."""
    upload_id = payload.upload_id
    with db.session() as s:
        edit = s.scalar(select(UserVideoEdit).where(UserVideoEdit.id == upload_id, UserVideoEdit.user_id == cu.id))
        if not edit:
            raise HTTPException(404, "Upload session not found")

        chunk_dir = TEMP_DIR / upload_id
        if not chunk_dir.exists():
            raise HTTPException(400, "No chunks found for this upload")

        chunks = sorted(chunk_dir.glob("chunk_*"))
        if not chunks:
            raise HTTPException(400, "No chunks found")

        raw_path = RAW_DIR / f"{upload_id}.mp4"
        with raw_path.open("wb") as out:
            for ch in chunks:
                with ch.open("rb") as src:
                    shutil.copyfileobj(src, out)

        # Cleanup temp chunks
        try:
            shutil.rmtree(chunk_dir, ignore_errors=True)
        except Exception:
            pass

        # Probe media
        try:
            info = probe_media(raw_path)
        except FileNotFoundError as e:
            edit.status = "failed"
            edit.error = f"Video processing engine unavailable: {e}"
            s.commit()
            raise HTTPException(503, f"Video processing engine unavailable: {e}") from None
        except Exception as e:
            edit.status = "failed"
            edit.error = f"Invalid video file: {e}"
            s.commit()
            raise HTTPException(422, f"Could not read uploaded video: {e}") from None

        # Detect silences
        silences = detect_silences(raw_path)

        # Default transcript mock/placeholder (word alignment)
        transcript = [
            {"word": edit.title, "start": 0.0, "end": min(2.5, info["duration"])},
        ]

        # Build initial EditSpec
        editspec = build_default_editspec(duration=info["duration"], silences=silences)

        edit.raw_video_path = str(raw_path)
        edit.duration_sec = info["duration"]
        edit.resolution = info["resolution"]
        edit.has_audio = info["has_audio"]
        edit.silences = silences
        edit.transcript = transcript
        edit.edit_spec = editspec
        edit.status = "ready"
        s.commit()

        return {
            "id": edit.id,
            "title": edit.title,
            "duration": edit.duration_sec,
            "resolution": edit.resolution,
            "has_audio": edit.has_audio,
            "silences": edit.silences,
            "transcript": edit.transcript,
            "edit_spec": edit.edit_spec,
            "status": edit.status,
            "stream_url": f"/api/video-editor/edits/{edit.id}/stream",
        }


@router.get("/edits/{edit_id}")
def get_edit(edit_id: str, cu: CurrentUser = Depends(current_user)) -> dict:
    """Get metadata, EditSpec, transcript, and render status for a video edit job."""
    with db.session() as s:
        edit = s.scalar(select(UserVideoEdit).where(UserVideoEdit.id == edit_id, UserVideoEdit.user_id == cu.id))
        if not edit:
            raise HTTPException(404, "Video edit not found")

        return {
            "id": edit.id,
            "title": edit.title,
            "duration": edit.duration_sec,
            "resolution": edit.resolution,
            "has_audio": edit.has_audio,
            "silences": edit.silences,
            "transcript": edit.transcript,
            "edit_spec": edit.edit_spec,
            "status": edit.status,
            "watermark": edit.watermark,
            "rendered_video_url": edit.rendered_video_url,
            "post_id": edit.post_id,
            "error": edit.error,
            "stream_url": f"/api/video-editor/edits/{edit.id}/stream",
        }


@router.get("/edits/{edit_id}/stream")
def stream_video(edit_id: str, cu: CurrentUser = Depends(current_user)):
    """Stream raw or rendered video with range header support."""
    with db.session() as s:
        edit = s.scalar(select(UserVideoEdit).where(UserVideoEdit.id == edit_id, UserVideoEdit.user_id == cu.id))
        if not edit:
            raise HTTPException(404, "Video edit not found")

        target_path = (edit.rendered_video_path or edit.raw_video_path or "").strip()
        if not target_path:
            raise HTTPException(404, "Video file not found on disk")

        target = Path(target_path)
        if not target.is_file():
            raise HTTPException(404, "Video file not found on disk")

        return FileResponse(str(target), media_type="video/mp4")


@router.post("/edits/{edit_id}/refine-prompt")
def refine_prompt(edit_id: str, payload: RefinePromptRequest, cu: CurrentUser = Depends(current_user)) -> dict:
    """Run AI Prompt Refiner to generate inspectable, toggleable EditSpec changes."""
    with db.session() as s:
        edit = s.scalar(select(UserVideoEdit).where(UserVideoEdit.id == edit_id, UserVideoEdit.user_id == cu.id))
        if not edit:
            raise HTTPException(404, "Video edit not found")

        new_spec = refine_edit_prompt(
            prompt=payload.prompt,
            current_editspec=edit.edit_spec or {},
            duration=edit.duration_sec,
            transcript=edit.transcript,
        )
        edit.edit_spec = new_spec
        s.commit()

        return {
            "edit_spec": new_spec,
            "summary": new_spec.get("summary", ""),
        }


@router.post("/edits/{edit_id}/render")
def render_video(edit_id: str, payload: RenderRequest | None = None, cu: CurrentUser = Depends(current_user)) -> dict:
    """Render final video based on active EditSpec, burning captions and watermark."""
    with db.session() as s:
        edit = s.scalar(select(UserVideoEdit).where(UserVideoEdit.id == edit_id, UserVideoEdit.user_id == cu.id))
        if not edit:
            raise HTTPException(404, "Video edit not found")

        user = s.get(User, cu.id)
        is_paid = _is_paid_subscriber(user) if user else False
        watermark = not is_paid  # AC-9: free users get watermark

        raw_path_str = (edit.raw_video_path or "").strip()
        if not raw_path_str:
            raise HTTPException(400, "No raw video uploaded yet")

        active_spec = payload.edit_spec if payload and payload.edit_spec else (edit.edit_spec or {})
        edit.status = "rendering"
        s.commit()

        dst_path = RENDER_DIR / f"{edit.id}_rendered.mp4"
        try:
            res = render_user_video(
                raw_video_path=raw_path_str,
                output_path=dst_path,
                editspec=active_spec,
                transcript=edit.transcript,
                watermark=watermark,
            )
            edit.rendered_video_path = res["output_path"]
            edit.rendered_video_url = f"/api/video-editor/edits/{edit.id}/stream"
            edit.watermark = watermark
            edit.status = "completed"
            s.commit()

            return {
                "ok": True,
                "status": "completed",
                "duration": res["duration"],
                "rendered_video_url": edit.rendered_video_url,
                "watermark": watermark,
            }
        except FileNotFoundError as e:
            edit.status = "failed"
            edit.error = str(e)
            s.commit()
            raise HTTPException(404, f"Source video not found: {e}") from None
        except Exception as e:
            edit.status = "failed"
            edit.error = str(e)
            s.commit()
            raise HTTPException(500, f"Render failed: {e}") from None


@router.post("/edits/{edit_id}/send-to-queue")
def send_to_queue(edit_id: str, cu: CurrentUser = Depends(current_user)) -> dict:
    """Hand off completed video edit directly into Mintly's approval queue."""
    with db.session() as s:
        try:
            post = handoff_to_approval_queue(video_edit_id=edit_id, user_id=cu.id, session=s)
        except ValueError as e:
            msg = str(e)
            raise HTTPException(404 if "not found" in msg.lower() else 400, msg) from None
        s.commit()

        return {
            "ok": True,
            "post_id": post.id,
            "status": post.status,
            "message": "Queued for approval. Review in Posts desk or Telegram bot.",
        }


@router.post("/edits/{edit_id}/fix-caption")
def fix_caption(edit_id: str, payload: CaptionFixRequest, cu: CurrentUser = Depends(current_user)) -> dict:
    """Fast-path inline caption typo correction without full re-render charge."""
    with db.session() as s:
        edit = s.scalar(select(UserVideoEdit).where(UserVideoEdit.id == edit_id, UserVideoEdit.user_id == cu.id))
        if not edit:
            raise HTTPException(404, "Video edit not found")

        raw_path_str = (edit.raw_video_path or "").strip()
        if not raw_path_str:
            raise HTTPException(400, "No raw video available to re-render captions")

        edit.transcript = payload.transcript
        s.commit()

        # Re-run light caption re-burn
        dst_path = RENDER_DIR / f"{edit.id}_rendered.mp4"
        try:
            res = render_user_video(
                raw_video_path=raw_path_str,
                output_path=dst_path,
                editspec=edit.edit_spec or {},
                transcript=payload.transcript,
                watermark=bool(edit.watermark),
            )
        except FileNotFoundError as e:
            edit.status = "failed"
            edit.error = str(e)
            s.commit()
            raise HTTPException(404, f"Source video not found: {e}") from None
        except Exception as e:
            edit.status = "failed"
            edit.error = str(e)
            s.commit()
            raise HTTPException(500, f"Caption re-render failed: {e}") from None

        edit.rendered_video_path = res["output_path"]
        edit.rendered_video_url = f"/api/video-editor/edits/{edit.id}/stream"
        edit.status = "completed"
        s.commit()

        return {
            "ok": True,
            "message": "Captions updated cleanly.",
            "rendered_video_url": edit.rendered_video_url,
        }
