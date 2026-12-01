"""Render a v2 scene spec to a reel (MP4) and a carousel (PNGs).

Each beat is voiced separately (edge-tts); the diagram changes exactly when the beat's trigger
word is spoken. Reels are capped at MAX_SECONDS: if the voice runs long it is re-synthesized
faster, and the render fails rather than ship an over-length reel.

Output: <out>/reel.mp4, <out>/reel_cover.jpg, <out>/carousel/slide_01.png ...

Usage:
    python -m src.reel_v2.render spec.json --out output/<date>/<slug> [--category SystemDesign]
        [--voice en-US-AndrewMultilingualNeural] [--carousel-only | --reel-only] [--preview 12.5]
"""
from __future__ import annotations

import argparse
import asyncio
import json
import math
import subprocess
import sys
from pathlib import Path

import edge_tts
import imageio_ffmpeg
from moviepy import AudioFileClip, CompositeAudioClip
from playwright.sync_api import sync_playwright

from src.config import TEMPLATES_DIR, load_brand
from src.logger import get_logger
from src.render_reel import Word, pick_voice, speakable
from src.reel_v2.spec import TRIGGER_STRIP, SceneSpec

log = get_logger("reel_v2.render")

TPL = TEMPLATES_DIR / "reel_v2"
TEMPLATE_FILES: dict[str, str] = {
    "arch_diagram": "reel.html",
    "kinetic_story": "kinetic_story.html",
    "listicle_steps": "listicle_steps.html",
    "versus_split": "versus_split.html",
}
W, H, FPS = 1080, 1920, 30
GAP, TAIL = 0.3, 1.4
MAX_SECONDS = 30.0
BASE_RATE, MAX_RATE = 6, 30   # edge-tts speed-up in percent


def launch(p):
    """Playwright's Chromium, or the system Edge if Playwright's browsers are missing."""
    try:
        return p.chromium.launch()
    except Exception as e:  # noqa: BLE001
        log.warning("bundled Chromium unavailable (%s); using Microsoft Edge", str(e).splitlines()[0])
        return p.chromium.launch(channel="msedge")


async def _tts(text: str, voice: str, rate: int, out: Path) -> list[Word]:
    comm = edge_tts.Communicate(text, voice, rate=f"+{rate}%", boundary="WordBoundary")
    words: list[Word] = []
    with out.open("wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                s = chunk["offset"] / 1e7
                words.append(Word(chunk["text"], s, s + chunk["duration"] / 1e7))
    return words


def _voice_beats(spec: SceneSpec, voice: str, rate: int, work: Path,
                 need_words: bool = True) -> tuple[list[Path], list[list[Word]], list[float]]:
    files, words, durs = [], [], []
    for i, b in enumerate(spec.beats):
        mp3 = work / f"beat_{i}.mp3"
        for attempt in range(1, 6):
            try:
                ws = asyncio.run(_tts(speakable(b.narration), voice, rate, mp3))
                with AudioFileClip(str(mp3)) as a:
                    d = a.duration
                if not ws and need_words:
                    raise RuntimeError("no word boundaries")
                break
            except Exception as e:  # noqa: BLE001 - edge-tts network errors
                log.warning("tts beat %d attempt %d: %s", i, attempt, e)
                if attempt == 5:
                    raise
        files.append(mp3); words.append(ws); durs.append(d)
    return files, words, durs


def _build_subs(ws: list[Word], beat_start: float, beat_dur: float, max_w: int = 4) -> list[dict]:
    """Chunk word boundaries into subtitle frames for karaoke rendering in the browser."""
    import re as _re
    if not ws:
        return []
    chunks: list[list[Word]] = []
    cur: list[Word] = []
    for w in ws:
        cur.append(w)
        if len(cur) >= max_w or _re.search(r"[.,!?;:]$", w.text):
            chunks.append(cur)
            cur = []
    if cur:
        chunks.append(cur)

    result = []
    for ci, chunk in enumerate(chunks):
        chunk_start = beat_start + chunk[0].start
        chunk_end = beat_start + (chunks[ci + 1][0].start if ci + 1 < len(chunks) else beat_dur)
        result.append({
            "start": chunk_start,
            "end": chunk_end,
            "words": [{"text": w.text, "start": beat_start + w.start} for w in chunk],
        })
    return result


def _spoken_at(narration: str, trigger: str, duration: float) -> float:
    """No word boundaries (Hinglish only): place the trigger by its position in the sentence."""
    ws = [w.lower().strip(TRIGGER_STRIP) for w in narration.split()]
    target = trigger.lower().strip(TRIGGER_STRIP)
    idx = ws.index(target) if target in ws else 0
    return duration * idx / max(1, len(ws))


def timeline(spec: SceneSpec, voice: str, work: Path, language: str = "en", theme: str = "") -> tuple[dict, Path]:
    """Voice every beat, fit the reel under MAX_SECONDS, and pin triggers to spoken words.
    Hinglish reels get no subtitles, so a voice without word boundaries is accepted there."""
    subtitles = language == "en"
    rate = BASE_RATE
    while True:
        files, words, durs = _voice_beats(spec, voice, rate, work, need_words=subtitles)
        total = sum(durs) + GAP * (len(durs) - 1) + TAIL
        if total <= MAX_SECONDS:
            break
        if rate >= MAX_RATE:
            raise ValueError(f"reel is {total:.1f}s even at +{rate}% speed; shorten the narration")
        need = (sum(durs) / (MAX_SECONDS - GAP * (len(durs) - 1) - TAIL - .3)) * (100 + rate) - 100
        rate = min(MAX_RATE, max(rate + 3, math.ceil(need)))
        log.info("voice is %.1fs (> %.0fs); re-synthesizing at +%d%%", total, MAX_SECONDS, rate)

    starts, t = [], 0.0
    for d in durs:
        starts.append(t)
        t += d + GAP
    triggers = []
    for i, (b, ws) in enumerate(zip(spec.beats, words)):
        target = b.trigger.lower().strip(TRIGGER_STRIP)
        hit = next((w.start for w in ws if w.text.lower().strip(TRIGGER_STRIP) == target), None)
        if not ws:
            hit = _spoken_at(b.narration, b.trigger, durs[i])
            log.warning("beat %d: no word boundaries; trigger %r placed at %.2fs by position", i, b.trigger, hit)
        elif hit is None:
            hit = next((w.start for w in ws if w.text.lower().strip(TRIGGER_STRIP).startswith(target[:4])), 0.0)
            log.warning("beat %d: trigger %r not matched exactly; using %.2fs", i, b.trigger, hit)
        triggers.append(starts[i] + hit)

    subs = [_build_subs(ws, starts[i], durs[i]) if subtitles else [] for i, ws in enumerate(words)]

    audio = work / "voice.m4a"
    clips = [AudioFileClip(str(f)).with_start(s) for f, s in zip(files, starts)]
    CompositeAudioClip(clips).with_duration(total).write_audiofile(str(audio), fps=44100, codec="aac", logger=None)
    for c in clips:
        c.close()
    log.info("voice %s at +%d%%: %.1fs over %d beats", voice, rate, total, len(spec.beats))
    return {"spec": spec.model_dump(), "handle": _effective_handle(), "theme": _effective_theme(theme),
            "starts": starts, "triggers": triggers, "total": round(total, 3), "subs": subs}, audio


def _effective_theme(theme: str = "") -> str:
    raw = (theme or "").strip()
    if not raw:
        try:
            from src.user_taste import get_user_taste
            raw = get_user_taste().template_style or ""
        except Exception:  # noqa: BLE001
            raw = ""
    slug = raw.strip().lower().replace(" ", "_").replace("-", "_")
    return slug if slug in ("technical_dark", "minimal_clean", "vibrant_lifestyle", "playful_colorful") else "technical_dark"


def _effective_handle() -> str:
    try:
        from src.user_taste import get_user_taste
        h = get_user_taste().effective_handle()
        if h:
            return h
    except Exception:  # noqa: BLE001
        pass
    return str(load_brand()["handle"])


def render_reel(spec: SceneSpec, out_dir: Path, voice: str | None = None, preview: float | None = None,
                language: str = "en", theme: str = "") -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    work = out_dir / "reel_work"
    work.mkdir(exist_ok=True)
    tl_file = work / "timeline.json"
    if preview is not None and tl_file.exists():
        tl, audio = json.loads(tl_file.read_text(encoding="utf-8")), work / "voice.m4a"
        if theme:
            tl["theme"] = _effective_theme(theme)
    else:
        tl, audio = timeline(spec, voice or pick_voice(language), work, language, theme=theme)
        tl_file.write_text(json.dumps(tl, ensure_ascii=False), encoding="utf-8")
    out = out_dir / "reel.mp4"
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    tpl_file = TPL / TEMPLATE_FILES.get(getattr(spec, "template_id", "arch_diagram"), "reel.html")
    if not tpl_file.exists():
        tpl_file = TPL / "reel.html"
    with sync_playwright() as p:
        browser = launch(p)
        try:
            page = browser.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
            page.goto(tpl_file.as_uri())
            page.evaluate("document.fonts.ready")
            page.evaluate("tl => setTimeline(tl)", tl)
            page.evaluate("async () => { await document.fonts.ready; fitAll(); }")  # fonts load on first use
            if preview is not None:
                page.evaluate("t => renderAt(t)", preview)
                shot = out_dir / f"preview_{preview:.1f}.png"
                page.screenshot(path=str(shot))
                return shot
            # Dedicated high-CTR thumbnail for every post (falls back to payoff frame if template lacks renderThumbnail)
            has_thumb = page.evaluate("() => typeof renderThumbnail === 'function'")
            if has_thumb:
                page.evaluate("tl => renderThumbnail(tl)", tl)
            else:
                page.evaluate("t => renderAt(t)", max(0.0, tl["starts"][-1] - 0.05))
            page.screenshot(path=str(out_dir / "reel_cover.jpg"), type="jpeg", quality=90)
            n = int(tl["total"] * FPS)
            proc = subprocess.Popen(
                [ff, "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(FPS), "-i", "-",
                 "-i", str(audio), "-map", "0:v", "-map", "1:a",
                 "-c:v", "libx264", "-vf", "scale=in_range=pc:out_range=tv,format=yuv420p", "-color_range", "tv",
                 "-preset", "medium", "-crf", "18", "-c:a", "aac", "-b:a", "160k",
                 "-movflags", "+faststart", "-shortest", str(out)],
                stdin=subprocess.PIPE)
            assert proc.stdin
            try:
                for f in range(n):
                    page.evaluate("t => renderAt(t)", f / FPS)
                    proc.stdin.write(page.screenshot(type="jpeg", quality=92))
                    if f % 150 == 0:
                        log.info("frame %d/%d", f, n)
            finally:
                if proc.stdin and not proc.stdin.closed:
                    proc.stdin.close()
                proc.wait()
            if proc.returncode != 0:
                raise RuntimeError(f"ffmpeg failed with exit code {proc.returncode}")
        finally:
            browser.close()
    log.info("reel %.1fs → %s (%.1f MB)", tl["total"], out, out.stat().st_size / 1e6)
    return out


def render_carousel(spec: SceneSpec, folder: Path, category: str = "", theme: str = "") -> list[Path]:
    """Write slide_01.png ... into `folder` (the classic <post>/carousel)."""
    w, h = (int(x) for x in load_brand()["carousel"]["size"].lower().split("x"))
    folder.mkdir(parents=True, exist_ok=True)
    paths = []
    if not theme:
        try:
            from src.user_taste import get_user_taste
            theme = get_user_taste().template_style
        except Exception:  # noqa: BLE001
            theme = "technical_dark"
    with sync_playwright() as p:
        browser = launch(p)
        try:
            page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
            page.goto((TPL / "carousel.html").as_uri())
            page.evaluate("document.fonts.ready")
            n = page.evaluate("([s, h, c, t]) => build(s, h, c, t)", [spec.model_dump(), _effective_handle(), category, theme])
            page.evaluate("async () => { await document.fonts.ready; fitAll(); }")  # fonts load on first use
            page.wait_for_timeout(200)
            for i, el in enumerate(page.query_selector_all(".slide"), 1):
                path = folder / f"slide_{i:02d}.png"
                el.screenshot(path=str(path))
                paths.append(path)
        finally:
            browser.close()
    log.info("carousel: %d slides → %s", n, folder)
    return paths


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Render a v2 scene spec")
    ap.add_argument("spec", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--category", default="")
    ap.add_argument("--voice")
    ap.add_argument("--language", choices=["en", "hi"], default="en", help="hi: Hinglish (Hindi voice, no subtitles)")
    ap.add_argument("--preview", type=float, help="reel: only screenshot this time (s)")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--carousel-only", action="store_true")
    g.add_argument("--reel-only", action="store_true")
    args = ap.parse_args(argv)
    spec = SceneSpec.model_validate_json(args.spec.read_text(encoding="utf-8"))
    if not args.reel_only and args.preview is None:
        render_carousel(spec, args.out / "carousel", args.category)
    if not args.carousel_only:
        render_reel(spec, args.out, args.voice, args.preview, args.language)
    return 0


if __name__ == "__main__":
    sys.exit(main())
