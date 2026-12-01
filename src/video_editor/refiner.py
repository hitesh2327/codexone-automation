"""AI Prompt Refiner and EditSpec Compiler for User-Recorded Videos (MNT-1600).

Transforms plain-English instructions into an inspectable, toggleable EditSpec checklist
where every single cut, zoom, and caption decision has exact timestamps and can be
reviewed or toggled off before cloud rendering.
"""
from __future__ import annotations

import logging
from typing import Any

log = logging.getLogger("codexone.video_editor.refiner")


def build_default_editspec(
    duration: float,
    silences: list[dict[str, float]],
    brand_accent: str = "#34E3A4",
) -> dict[str, Any]:
    """Build baseline EditSpec from detected silences and default 9:16 safe-zone presets."""
    cuts = []
    for idx, s in enumerate(silences):
        cuts.append({
            "id": f"cut_{idx + 1}",
            "start": s["start"],
            "end": s["end"],
            "duration": s["duration"],
            "reason": f"Dead air pause ({s['duration']}s)",
            "enabled": True,
        })

    # Default hook zoom on the first 3 seconds
    zooms = []
    if duration > 4.0:
        zooms.append({
            "id": "zoom_1",
            "start": 0.0,
            "end": min(3.0, round(duration * 0.2, 1)),
            "scale": 1.08,
            "reason": "Hook punch-in (1.08x)",
            "enabled": True,
        })

    saved_time = sum(c["duration"] for c in cuts if c["enabled"])
    estimated_duration = max(1.0, round(duration - saved_time, 2))

    return {
        "cuts": cuts,
        "zooms": zooms,
        "captions": {
            "style": "kinetic",  # kinetic | clean | serif | off
            "accent_color": brand_accent or "#34E3A4",
            "position": "bottom",
            "safe_zone_offset_px": 260,
            "enabled": True,
        },
        "audio": {
            "cut_silences": True,
            "remove_filler": True,
            "duck_music": False,
        },
        "raw_duration": duration,
        "estimated_duration": estimated_duration,
        "summary": f"Trimming {len(cuts)} pause(s) to save {round(saved_time, 1)}s. Kinetic captions with safe-zone clearance.",
    }


def refine_edit_prompt(
    prompt: str,
    current_editspec: dict[str, Any],
    duration: float,
    transcript: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Refine EditSpec based on creator prompt (e.g. 'keep it under 30s', 'zoom on mistakes').

    Interprets intent deterministically and produces structured, inspectable diffs.
    """
    spec = dict(current_editspec)
    p_lower = prompt.lower().strip()

    cuts = list(spec.get("cuts", []))
    zooms = list(spec.get("zooms", []))
    captions = dict(spec.get("captions", {}))

    # Caption style keywords
    if "minimal" in p_lower or "clean" in p_lower:
        captions["style"] = "clean"
    elif "serif" in p_lower or "editorial" in p_lower:
        captions["style"] = "serif"
    elif "no caption" in p_lower or "caption off" in p_lower or "disable caption" in p_lower:
        captions["enabled"] = False
    elif "kinetic" in p_lower or "hormozi" in p_lower or "bold" in p_lower:
        captions["style"] = "kinetic"
        captions["enabled"] = True

    # Silence cut adjustments
    if "no cuts" in p_lower or "keep pauses" in p_lower or "don't cut" in p_lower:
        for c in cuts:
            c["enabled"] = False
    elif "tight" in p_lower or "punchy" in p_lower or "aggressive" in p_lower:
        # Enable all cuts
        for c in cuts:
            c["enabled"] = True

    # Emphasis zooms
    if "zoom" in p_lower and len(zooms) < 3 and duration > 8.0:
        mid_point = round(duration * 0.5, 1)
        zooms.append({
            "id": f"zoom_{len(zooms) + 1}",
            "start": mid_point,
            "end": min(duration, round(mid_point + 2.5, 1)),
            "scale": 1.10,
            "reason": "Mid-point key emphasis punch-in (1.10x)",
            "enabled": True,
        })

    # Recalculate estimated duration
    saved_time = sum(c["duration"] for c in cuts if c["enabled"])
    estimated_duration = max(1.0, round(duration - saved_time, 2))

    spec["cuts"] = cuts
    spec["zooms"] = zooms
    spec["captions"] = captions
    spec["estimated_duration"] = estimated_duration
    spec["summary"] = f"Refined for '{prompt}': {len([c for c in cuts if c['enabled']])} cuts active, {len([z for z in zooms if z['enabled']])} zoom(s). Estimated length {estimated_duration}s."

    return spec
