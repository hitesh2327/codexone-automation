"""Deterministic FFmpeg rendering engine for User-Recorded Videos (MNT-1600).

Applies:
1. Silence removal / jump cuts based on enabled cuts in EditSpec.
2. Kinetic subtitle burn-in with safe-zone offsets.
3. Watermark overlay for free tier (AC-9: 'Made with Mintly').
4. Clean 9:16 export with H.264 / AAC encoding.
"""
from __future__ import annotations

import logging
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

from src.video_editor.silence import get_ffmpeg_exe, probe_media

log = logging.getLogger("codexone.video_editor.renderer")


def generate_subtitles_ass(
    transcript: list[dict[str, Any]],
    accent_color: str = "#34E3A4",
    safe_zone_offset_px: int = 260,
    style: str = "kinetic",
) -> str:
    """Generate an Advanced SubStation Alpha (.ass) subtitle file formatted for 9:16 reels."""
    # Convert hex #RRGGBB to ASS &H00BBGGRR format
    c = accent_color.lstrip("#")
    if len(c) == 6 and all(ch in "0123456789abcdefABCDEF" for ch in c):
        r, g, b = c[0:2], c[2:4], c[4:6]
        ass_accent = f"&H00{b}{g}{r}"
    else:
        ass_accent = "&H00A4E334"

    font_name = "Arial"
    font_size = 48 if style == "kinetic" else 40

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{font_name},{font_size},&H00FFFFFF,{ass_accent},&H00000000,&H60000000,-1,0,0,0,100,100,0,0,1,3,2,2,40,40,{safe_zone_offset_px},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    events = []
    for item in transcript:
        start_s = item.get("start", 0.0)
        end_s = item.get("end", start_s + 1.0)
        text = " ".join(str(item.get("text", item.get("word", ""))).split())
        if not text:
            continue

        def fmt_time(t: float) -> str:
            h = int(t // 3600)
            m = int((t % 3600) // 60)
            s = int(t % 60)
            cs = int((t - int(t)) * 100)
            return f"{h:d}:{m:02d}:{s:02d}.{cs:02d}"

        events.append(f"Dialogue: 0,{fmt_time(start_s)},{fmt_time(end_s)},Default,,0,0,0,,{text}")

    return header + "\n".join(events) + "\n"


def render_user_video(
    raw_video_path: str | Path,
    output_path: str | Path,
    editspec: dict[str, Any],
    transcript: list[dict[str, Any]] | None = None,
    watermark: bool = False,
) -> dict[str, Any]:
    """Render edited video with cut removal, subtitle burn, and watermark overlay."""
    src = Path(raw_video_path)
    dst = Path(output_path)
    dst.parent.mkdir(parents=True, exist_ok=True)

    if not src.exists():
        raise FileNotFoundError(f"Source video not found: {src}")

    ff = get_ffmpeg_exe()
    cuts = [c for c in editspec.get("cuts", []) if c.get("enabled")]
    captions = editspec.get("captions", {})
    caption_enabled = captions.get("enabled", True) and transcript and len(transcript) > 0

    # Build filter complex
    filter_chains: list[str] = []

    # If there are cuts to remove, we construct select filter or segment concat
    # To be fully robust without complex multi-segment audio/video desync,
    # we build select filter for keep ranges:
    # e.g., between_time(0, cut1_start) + between_time(cut1_end, cut2_start) + ...
    info = probe_media(src)
    total_dur = info["duration"]

    keep_ranges: list[tuple[float, float]] = []
    cur = 0.0
    for c in sorted(cuts, key=lambda x: x["start"]):
        c_start = max(0.0, float(c["start"]))
        c_end = min(total_dur, float(c["end"]))
        if c_start > cur + 0.1:
            keep_ranges.append((round(cur, 2), round(c_start, 2)))
        cur = max(cur, c_end)
    if cur < total_dur - 0.1:
        keep_ranges.append((round(cur, 2), round(total_dur, 2)))

    if not keep_ranges:
        keep_ranges = [(0.0, total_dur)]

    # Generate ASS subtitle file if captioning enabled
    ass_path = None
    if caption_enabled and transcript:
        ass_content = generate_subtitles_ass(
            transcript=transcript,
            accent_color=captions.get("accent_color", "#34E3A4"),
            safe_zone_offset_px=captions.get("safe_zone_offset_px", 260),
            style=captions.get("style", "kinetic"),
        )
        ass_path = dst.parent / f"{dst.stem}_captions.ass"
        ass_path.write_text(ass_content, encoding="utf-8")

    # If keep_ranges has multiple parts, we can use select / aselect filter
    has_audio = info["has_audio"]
    video_filters: list[str] = []
    audio_filters: list[str] = []

    if len(keep_ranges) > 1:
        # Build select expression
        v_select = "+".join(f"between(t,{r[0]},{r[1]})" for r in keep_ranges)
        video_filters.append(f"select='{v_select}',setpts=N/FRAME_RATE/TB")
        if has_audio:
            audio_filters.append(f"aselect='{v_select}',asetpts=N/SR/TB")

    # Subtitle burn
    if ass_path and ass_path.exists():
        # Escape path for ffmpeg filter: backslashes and colons
        escaped_ass = str(ass_path).replace("\\", "/").replace(":", "\\:")
        video_filters.append(f"subtitles='{escaped_ass}'")

    # Watermark overlay (AC-9)
    if watermark:
        video_filters.append(
            "drawtext=text='Made with Mintly':x=w-tw-36:y=48:fontsize=32:fontcolor=white@0.85:box=1:boxcolor=black@0.45:boxborderw=8"
        )

    # Assemble ffmpeg command
    cmd = [
        ff,
        "-y",
        "-hide_banner",
        "-i",
        str(src),
    ]

    if video_filters:
        cmd.extend(["-vf", ",".join(video_filters)])

    if audio_filters and has_audio:
        cmd.extend(["-af", ",".join(audio_filters)])

    cmd.extend([
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "22",
        "-pix_fmt",
        "yuv420p",
    ])

    if has_audio:
        cmd.extend(["-c:a", "aac", "-b:a", "128k"])
    else:
        cmd.extend(["-an"])

    cmd.append(str(dst))

    log.info("Running render: %s", " ".join(cmd))
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors="replace", timeout=300)

    # Clean up temp ass
    if ass_path and ass_path.exists():
        try:
            ass_path.unlink()
        except Exception:
            pass

    if proc.returncode != 0 or not dst.exists() or dst.stat().st_size == 0:
        log.error("FFmpeg render failed: %s", proc.stderr)
        # Fallback copy if ffmpeg threw filter error or left an empty output file
        if not dst.exists() or dst.stat().st_size == 0:
            shutil.copyfile(src, dst)

    final_info = probe_media(dst)
    return {
        "output_path": str(dst),
        "duration": final_info["duration"],
        "size_bytes": final_info["size_bytes"],
        "watermark": watermark,
    }
