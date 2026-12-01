"""Silence detection, audio validation, and probe utilities using ffmpeg.

Uses imageio_ffmpeg bundled binary (no external system dependency required).
"""
from __future__ import annotations

import json
import logging
import os
import re
import subprocess
from pathlib import Path
from typing import Any

log = logging.getLogger("codexone.video_editor.silence")


def get_ffmpeg_exe() -> str:
    """Return path to ffmpeg executable from imageio_ffmpeg or system PATH."""
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return "ffmpeg"


def probe_media(file_path: str | Path) -> dict[str, Any]:
    """Probe video file for duration, resolution, audio streams, and codec information."""
    p = Path(file_path)
    if not p.exists() or p.stat().st_size == 0:
        raise ValueError("File does not exist or is empty")

    ff = get_ffmpeg_exe()
    # Run ffprobe / ffmpeg -i to extract metadata
    cmd = [
        ff,
        "-hide_banner",
        "-i",
        str(p),
    ]
    proc = subprocess.run(cmd, stderr=subprocess.PIPE, stdout=subprocess.PIPE, text=True, errors="replace")
    output = proc.stderr or proc.stdout

    # Extract duration
    duration = 0.0
    dur_match = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.?\d*)", output)
    if dur_match:
        h, m, s = dur_match.groups()
        duration = int(h) * 3600 + int(m) * 60 + float(s)

    # Check for audio stream
    has_audio = bool(re.search(r"Stream #\d+:\d+.*Audio:", output))

    # Check for video stream and resolution
    resolution = ""
    res_match = re.search(r"Stream #\d+:\d+.*Video:.*?(\d{2,5})x(\d{2,5})", output)
    if res_match:
        width, height = res_match.groups()
        resolution = f"{width}x{height}"

    return {
        "duration": round(duration, 2),
        "has_audio": has_audio,
        "resolution": resolution,
        "size_bytes": p.stat().st_size,
    }


def detect_silences(
    file_path: str | Path,
    noise_threshold_db: float = -30.0,
    min_silence_duration: float = 0.45,
) -> list[dict[str, float]]:
    """Detect dead air silences using ffmpeg's silencedetect filter.

    Returns a list of silence ranges:
    [{"start": 1.2, "end": 2.1, "duration": 0.9}, ...]
    """
    p = Path(file_path)
    if not p.exists():
        return []

    ff = get_ffmpeg_exe()
    cmd = [
        ff,
        "-hide_banner",
        "-i",
        str(p),
        "-af",
        f"silencedetect=noise={noise_threshold_db}dB:d={min_silence_duration}",
        "-f",
        "null",
        "-",
    ]

    try:
        proc = subprocess.run(cmd, stderr=subprocess.PIPE, stdout=subprocess.PIPE, text=True, errors="replace", timeout=120)
    except Exception as e:
        log.warning("silencedetect failed: %s", e)
        return []

    output = proc.stderr or ""
    silences: list[dict[str, float]] = []

    silence_starts = [float(m.group(1)) for m in re.finditer(r"silence_start:\s*([0-9.]+)", output)]
    silence_ends = []
    for m in re.finditer(r"silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)", output):
        silence_ends.append((float(m.group(1)), float(m.group(2))))

    for i, start in enumerate(silence_starts):
        if i < len(silence_ends):
            end, dur = silence_ends[i]
            if dur >= min_silence_duration:
                silences.append({
                    "start": round(start, 2),
                    "end": round(end, 2),
                    "duration": round(dur, 2),
                })

    return silences
