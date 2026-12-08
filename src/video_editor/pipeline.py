"""Pipeline integration for User-Recorded Videos (MNT-1600).

Connects completed video edits directly into Mintly's multi-platform publishing engine:
- Creates a Post (`kind="reel"`, `status="pending"`) in SQLite / PostgreSQL.
- Auto-generates Instagram & YouTube Shorts captions and hashtags.
- Queues Telegram approval notification.
- Supports 1-click publishing or download mode.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from src import db
from src.db.models import Post, User, UserVideoEdit

log = logging.getLogger("codexone.video_editor.pipeline")


def generate_social_copy(
    title: str,
    transcript: list[dict[str, Any]] | None = None,
    niche: str = "software engineering",
) -> dict[str, str]:
    """Generate high-retention Instagram caption, YouTube Shorts title & description."""
    # Synthesize text from transcript
    words = []
    if transcript:
        for t in transcript:
            w = t.get("text", t.get("word", "")).strip()
            if w:
                words.append(w)
    speech = " ".join(words) if words else title

    # Hook line
    hook = speech[:110].strip()
    if not hook.endswith((".", "!", "?")):
        hook += "..."

    caption = (
        f"{hook}\n\n"
        f"Quick breakdown for {niche} creators & engineers.\n\n"
        f"Bookmark this reel for your next build.\n\n"
        f"#{niche.replace(' ', '')} #buildinpublic #techtok #devtips #coding"
    )

    yt_title = f"{title[:80]} #Shorts" if "#Shorts" not in title else title[:95]
    yt_description = f"{speech[:400]}\n\n#Shorts #Code #Engineering"

    return {
        "caption": caption,
        "yt_title": yt_title,
        "yt_description": yt_description,
    }


def handoff_to_approval_queue(
    video_edit_id: str,
    user_id: int,
    session: Session,
) -> Post:
    """Create a pending Post (kind='reel') for the completed user video edit."""
    edit = session.scalar(
        select(UserVideoEdit).where(UserVideoEdit.id == video_edit_id, UserVideoEdit.user_id == user_id)
    )
    if not edit:
        raise ValueError(f"Video edit {video_edit_id} not found for user {user_id}")

    if not edit.rendered_video_path and not edit.rendered_video_url:
        raise ValueError("Cannot handoff video edit that has not been rendered yet")

    now = datetime.now(timezone.utc)
    post_id = f"reel_{edit.id}"

    # Idempotent: return existing Post if already handed off
    existing_post = session.get(Post, edit.post_id) if edit.post_id else None
    if existing_post is None:
        existing_post = session.get(Post, post_id)
    if existing_post is not None:
        if edit.post_id != existing_post.id or edit.status != "queued":
            edit.post_id = existing_post.id
            edit.status = "queued"
            session.flush()
        return existing_post

    # Auto generate social captions
    copy = generate_social_copy(title=edit.title, transcript=edit.transcript)

    video_url = edit.rendered_video_url or f"/api/video-editor/edits/{edit.id}/stream"

    # Create Post in approval flow
    post = Post(
        id=post_id,
        kind="reel",
        date=now.date(),
        topic=edit.title,
        category="User Video",
        source_url="",
        angle="Creator-recorded walkthrough",
        post_dir=str(Path(edit.rendered_video_path or edit.raw_video_path).parent),
        caption=copy["caption"],
        media={
            "reel": video_url,
            "cover": "",
            "local_reel_path": edit.rendered_video_path or edit.raw_video_path,
        },
        status="pending",
        publish_at=now,
        voice="User Voice",
        language="en",
        version=1,
        created_at=now,
        targets=["ig", "yt"],
        platforms={
            "ig": {"status": "pending"},
            "yt": {
                "status": "pending",
                "title": copy["yt_title"],
                "description": copy["yt_description"],
            },
        },
        user_id=user_id,
    )

    session.add(post)
    edit.post_id = post_id
    edit.status = "queued"
    session.flush()

    log.info("Handed off video edit %s to Post %s (status=pending)", edit.id, post_id)
    return post
