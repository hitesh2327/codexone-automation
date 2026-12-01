"""Render a 1080x1920 reel: edge-tts voiceover + animated scenes + word-highlight subtitles.

Scenes: hook → point 1 → [demo walkthrough] → point 2 → point 3 → CTA.

Every narration part is synthesized separately, so visuals change exactly when the
voice moves on. The demo scene animates a data structure: one voiced part per step,
state changes crossfade, and pointer labels (i, j, slow, fast, …) glide between cells.
Subtitles come from edge-tts word boundaries (current word highlighted). Background
music is optional.

Output: output/<date>/<slug>/reel.mp4 (+ reel_cover.jpg)

Usage:
    python -m src.render_reel output/<date>/<slug>/content.json [--music path.mp3] [--dry-run]
"""
from __future__ import annotations

import argparse
import asyncio
import html
import re
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

import edge_tts
import numpy as np
from moviepy import AudioFileClip, CompositeAudioClip, VideoClip, afx
from PIL import Image

from src.config import load_brand
from src.gen_content import Content
from src.html_render import brand_context, browser_page, emphasize, env
from src.logger import get_logger

log = get_logger("render_reel")

W, H, FPS = 1080, 1920, 30
GAP = 0.20          # tight silence between scenes (s) so dead air doesn't trigger swipes
PART_GAP = 0.20     # silence between demo steps (s)
TAIL = 0.25         # brief tail (s) so loop-back endings snap cleanly into beat 1 on replay
MOVE = 0.45         # pointer glide duration (s)
HOP = 0.3           # per-node hop when a linked-list pointer follows its next links (s)
XFADE = 0.25        # crossfade between demo steps (s)
TTS_RATE = "+10%"
MUSIC_VOLUME = 0.12


def speakable(text: str) -> str:
    """Apply brand `pronunciations` (e.g. codexonebyhitesh -> Code Xone By Hitesh) for TTS."""
    for word, spoken in (load_brand().get("pronunciations") or {}).items():
        text = re.sub(rf"@?\b{re.escape(word)}\b", spoken, text, flags=re.IGNORECASE)
    return text


def voice_short_name(voice: str) -> str:
    """en-US-AndrewMultilingualNeural -> Andrew"""
    return voice.split("-")[2].replace("Multilingual", "").replace("Neural", "")


# Used when the brand has no `voices_hi` (in production the brand is a DB copy of brand/config.yaml).
DEFAULT_VOICES_HI = ["hi-IN-MadhurNeural", "hi-IN-SwaraNeural"]


def voices_for(language: str = "en") -> list[str]:
    """The rotation for a narration language: brand `voices` (English) or `voices_hi` (Hinglish)."""
    brand = load_brand()
    if language == "hi":
        return brand.get("voices_hi") or DEFAULT_VOICES_HI
    return brand.get("voices") or [brand["voice"]]


def voice_from_feedback(feedback: str, language: str = "en") -> str | None:
    """A rotation voice named in reviewer feedback ("change the voice to Andrew"), if any.
    Only the post's own language counts, so "use Swara" never puts a Hindi voice on an English script."""
    for v in voices_for(language):
        if v and re.search(rf"\b{re.escape(voice_short_name(v))}\b", feedback or "", re.IGNORECASE):
            return v
    return None


def pick_voice(language: str = "en") -> str:
    """Round-robin over the language's voices: the Nth rotation-era reel gets voices[N % len].

    Counts queued reels of that language that recorded a voice, so the rotation survives CI runs
    (data/queue.json is committed) and started at voices[0]. Each language rotates on its own.
    """
    voices = voices_for(language)
    try:
        from src import queue_store as q
        n = sum(1 for i in q.load() if i.kind == "reel" and i.voice and i.language == language)
    except Exception:
        n = 0
    return voices[n % len(voices)]


@dataclass
class Word:
    text: str
    start: float
    end: float


@dataclass
class Part:
    narration: str
    audio: Path | None = None
    words: list[Word] = field(default_factory=list)
    duration: float = 0.0
    offset: float = 0.0       # start within its scene


@dataclass
class Scene:
    kind: str                 # hook | point | demo | cta
    on_screen: str
    parts: list[Part]
    index: int = 0
    start: float = 0.0

    @property
    def duration(self) -> float:
        last = self.parts[-1]
        return last.offset + last.duration


# --------------------------------------------------------------------------- #
# TTS
# --------------------------------------------------------------------------- #
async def _tts(text: str, voice: str, out: Path) -> list[Word]:
    comm = edge_tts.Communicate(text, voice, rate=TTS_RATE, boundary="WordBoundary")
    words: list[Word] = []
    with out.open("wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 1e7
                words.append(Word(chunk["text"], start, start + chunk["duration"] / 1e7))
    return words


def synthesize(part: Part, voice: str, out: Path, label: str, retries: int = 5, need_words: bool = True) -> None:
    """need_words=False (Hinglish: no subtitles) accepts audio without word boundaries."""
    for attempt in range(1, retries + 1):
        try:
            part.words = asyncio.run(_tts(speakable(part.narration), voice, out))
            part.audio = out
            with AudioFileClip(str(out)) as a:
                part.duration = a.duration
            if not part.words and need_words:
                raise RuntimeError("no word boundaries returned")
            return
        except Exception as e:  # edge-tts raises various network errors
            log.warning("TTS failed for %s (attempt %d/%d): %s", label, attempt, retries, e)
            time.sleep(min(5 * 2 ** (attempt - 1), 30))  # 5, 10, 20, 30s: the service has brief outages
    raise RuntimeError(f"edge-tts failed for '{label}' after {retries} attempts")


# --------------------------------------------------------------------------- #
# Subtitles
# --------------------------------------------------------------------------- #
def chunk_words(words: list[Word], max_words: int = 3, max_chars: int = 18) -> list[list[Word]]:
    chunks, cur = [], []
    for w in words:
        cur.append(w)
        text_len = sum(len(x.text) + 1 for x in cur)
        if len(cur) >= max_words or text_len >= max_chars or re.search(r"[.,!?;:]$", w.text):
            chunks.append(cur)
            cur = []
    if cur:
        chunks.append(cur)
    return chunks


def caption_html(chunk: list[Word], active: int) -> str:
    return '<div class="cap">' + " ".join(
        f'<span class="{"on" if i == active else ""}">{html.escape(w.text)}</span>'
        for i, w in enumerate(chunk)) + "</div>"


# --------------------------------------------------------------------------- #
# Scene text
# --------------------------------------------------------------------------- #
def scene_html(scene: Scene, handle: str) -> str:
    big = emphasize(scene.on_screen)
    if scene.kind == "point":
        top = f'<div class="num">{scene.index:02d}</div>'
    elif scene.kind == "cta":
        top = '<div class="kicker">SAVE &amp; SHARE</div>'
    else:
        top = ""
    extra = (f'<div class="kicker" style="margin:56px 0 0;background:var(--primary)">{html.escape(handle)}</div>'
             if scene.kind == "cta" else "")
    return f'<div class="scene" style="display:flex;flex-direction:column;align-items:center">{top}<div class="big">{big}</div>{extra}</div>'


def _snap(page, selector: str, out: Path, pad: int = 40) -> tuple[Path, tuple[int, int], dict]:
    """Screenshot just `selector`'s box (transparent bg). Returns path, image position, element box."""
    box = page.locator(selector).first.bounding_box()
    clip = {"x": max(0, box["x"] - pad), "y": max(0, box["y"] - pad),
            "width": min(W, box["width"] + 2 * pad), "height": min(H, box["height"] + 2 * pad)}
    page.screenshot(path=str(out), clip=clip, omit_background=True)
    return out, (int(clip["x"]), int(clip["y"])), box


def _show(page, mode: str, inner: str) -> None:
    page.evaluate("([m, h]) => window.__show(m, h)", [mode, inner])


# --------------------------------------------------------------------------- #
# Compositing
# --------------------------------------------------------------------------- #
def _ease_out(x: float) -> float:
    x = min(max(x, 0.0), 1.0)
    return 1 - (1 - x) ** 3


def _ease_in_out(x: float) -> float:
    x = min(max(x, 0.0), 1.0)
    return 4 * x ** 3 if x < 0.5 else 1 - (-2 * x + 2) ** 3 / 2


@dataclass
class _Layer:
    """A transparent PNG visible in [start, end), optionally animated.

    animate: slide up + fade in (scene entrances)
    fade_in / fade_out: opacity ramps (crossfades)
    keys: [(time, x, y, duration), ...] -- glide to each (x, y) starting at its time
    """
    rgb: np.ndarray
    alpha: np.ndarray
    x: int
    y: int
    start: float
    end: float
    animate: bool = False
    fade_in: float = 0.0
    fade_out: float = 0.0
    keys: list[tuple[float, int, int, float]] | None = None

    @classmethod
    def load(cls, path: Path, x: int, y: int, start: float, end: float, **kw) -> "_Layer":
        img = np.asarray(Image.open(path).convert("RGBA"), dtype=np.float32)
        return cls(img[..., :3], img[..., 3:] / 255.0, x, y, start, end, **kw)

    def _pos(self, t: float) -> tuple[float, float]:
        if not self.keys:
            return self.x, self.y
        i = max((k for k, key in enumerate(self.keys) if key[0] <= t), default=0)
        t_i, x_i, y_i, dur = self.keys[i]
        _, x_p, y_p, _ = self.keys[i - 1] if i > 0 else self.keys[0]
        a = _ease_in_out((t - t_i) / dur)
        return x_p + (x_i - x_p) * a, y_p + (y_i - y_p) * a

    def blend(self, frame: np.ndarray, t: float) -> None:
        local, opacity, dy = t - self.start, 1.0, 0
        if self.animate:
            opacity, dy = min(local / 0.35, 1.0), int(70 * (1 - _ease_out(local / 0.45)))
        elif self.fade_in:
            opacity = min(local / self.fade_in, 1.0)
        if self.fade_out and self.end - t < self.fade_out:
            opacity *= max(0.0, (self.end - t) / self.fade_out)
        if opacity <= 0:
            return
        h, w = self.alpha.shape[:2]
        x, y = self._pos(t)
        x = int(min(max(x, 0), W - w))
        y = int(min(max(y + dy, 0), H - h))
        region = frame[y:y + h, x:x + w]
        a = self.alpha * opacity if opacity < 1 else self.alpha
        region += (self.rgb - region) * a


# --------------------------------------------------------------------------- #
# Build
# --------------------------------------------------------------------------- #
def build_scenes(content: Content) -> list[Scene]:
    r = content.reel
    scenes = [Scene("hook", r.hook_on_screen, [Part(r.hook_narration)])]
    points = [Scene("point", p.on_screen, [Part(p.narration)], i) for i, p in enumerate(r.points, 1)]
    scenes.append(points[0])
    if content.demo:
        scenes.append(Scene("demo", content.demo.title, [Part(s.narration) for s in content.demo.steps]))
    scenes += points[1:]
    scenes.append(Scene("cta", r.cta_on_screen, [Part(r.cta_narration)]))
    return scenes


def _list_path(demo: dict, n: int, src: int, dst: int) -> list[int]:
    """Nodes a linked-list pointer passes through going src → dst via next links (incl. dst)."""
    path, cur = [], src
    for _ in range(n + 1):
        if cur == dst and path:
            return path
        nxt = cur + 1 if cur + 1 < n else demo["cycle_to"]
        if nxt < 0:
            break
        path.append(nxt)
        cur = nxt
        if cur == dst:
            return path
    return [dst]


def _demo_layers(page, content: Content, scene: Scene, work: Path, is_last: bool) -> list[_Layer]:
    """Step snapshots (crossfading) + one gliding sprite per pointer name."""
    demo = content.demo.model_dump()
    steps = demo["steps"]
    scene_end = scene.start + scene.duration + (TAIL if is_last else GAP)
    starts = [scene.start + p.offset for p in scene.parts]
    layers: list[_Layer] = []
    step_geo = []

    for k in range(len(steps)):
        geo = page.evaluate("([v, k]) => window.__viz(v, k)", [demo, k])
        step_geo.append(geo)
        path, pos, _ = _snap(page, "#viz .viz-wrap", work / f"demo_{k}.png")
        end = starts[k + 1] + XFADE if k + 1 < len(steps) else scene_end
        layers.append(_Layer.load(path, *pos, starts[k], end, animate=k == 0,
                                  fade_in=0 if k == 0 else XFADE,
                                  fade_out=0.2 if k == len(steps) - 1 and not is_last else 0))

    # Pointer sprites
    names: list[str] = []
    for st in steps:
        for p in st["pointers"]:
            if p["name"] not in names:
                names.append(p["name"])
    for name in names:
        dir_ = step_geo[0]["dir"]
        page.evaluate("([n, d]) => window.__ptr(n, d)", [name, dir_])
        path, (ix, iy), box = _snap(page, "#ptr .viz-ptr", work / f"ptr_{re.sub(r'[^a-z0-9]', '_', name.lower())}.png", pad=6)
        off_x, off_y = box["x"] - ix, box["y"] - iy          # element offset inside the image
        bw, bh = box["width"], box["height"]

        def place(geo: dict, index: int, rank: int) -> tuple[int, int]:
            cell = geo["positions"][index]
            if dir_ == "up":
                ex, ey = cell["cx"] - bw / 2, cell["bottom"] + rank * (bh + 6)
            else:
                ex, ey = cell["right"] + rank * (bw + 6), cell["cy"] - bh / 2
            return int(ex - off_x), int(ey - off_y)

        segment: list[tuple[float, int, int, float]] = []
        seg_start, prev_index = None, None
        for k, st in enumerate(steps + [None]):              # sentinel closes the last segment
            here = [p for p in (st or {}).get("pointers", [])]
            match = next((p for p in here if p["name"] == name), None)
            cell = step_geo[k]["positions"][match["index"]] if (st and match and
                                                               match["index"] < len(step_geo[k]["positions"])) else None
            if cell:
                rank = [p["index"] for p in here[:here.index(match)]].count(match["index"])
                if seg_start is None:
                    seg_start = starts[k]
                n = len(step_geo[k]["positions"])
                if (demo["kind"] == "linked_list" and prev_index is not None
                        and prev_index != match["index"]):
                    # Follow the next links node by node (shows e.g. fast wrapping around a cycle).
                    hops = _list_path(demo, n, prev_index, match["index"])
                    for h, node in enumerate(hops):
                        x, y = place(step_geo[k], node, rank if node == match["index"] else 0)
                        segment.append((starts[k] + h * HOP, x, y, HOP))
                else:
                    segment.append((starts[k], *place(step_geo[k], match["index"], rank), MOVE))
                prev_index = match["index"]
            elif seg_start is not None:
                seg_end = starts[k] + XFADE if st else scene_end
                layers.append(_Layer.load(path, segment[0][1], segment[0][2], seg_start, seg_end,
                                          fade_in=XFADE if seg_start > scene.start else 0.35,
                                          fade_out=0.2, keys=segment))
                segment, seg_start, prev_index = [], None, None
    return layers


def _warn_v2_retention(spec, language: str) -> None:
    """Surface retention risks (slow hook or >24s pacing) before rendering."""
    beats = getattr(spec, "beats", None) or []
    if not beats:
        return
    words = sum(len(b.narration.split()) for b in beats)
    if words > 68:
        log.warning("retention risk: %d narration words (~%.1fs) exceeds 18-24s sweet spot", words, words / 2.8)
    if language == "en":
        try:
            from src.hookscore import run as score_hook
            _, score, verdict, flags = score_hook(beats[0].narration)
            if verdict == "WEAK" or flags:
                log.warning("retention risk: beat 1 hook scored %.0f (%s)%s", score, verdict,
                            f"; flags: {', '.join(flags)}" if flags else "")
        except Exception:  # noqa: BLE001
            pass


def render_reel(content: Content, out_dir: Path, music: Path | None = None,
                dry_run: bool = False, voice: str | None = None) -> Path | None:
    from src.reel_v2 import pipeline as v2
    if (spec := v2.scene_of(content, out_dir)) is not None:
        if dry_run:
            for b in spec.beats:
                log.info("[dry-run] v2 %-22s | %s", b.heading, b.narration)
            return None
        from src.reel_v2.render import render_reel as render_v2
        _warn_v2_retention(spec, content.language)
        v2.save_scene(spec, out_dir)
        try:
            return render_v2(spec, out_dir, voice or pick_voice(content.language), language=content.language)
        except RuntimeError as e:
            msg = str(e).lower()
            if "no word boundaries" in msg or "edge-tts" in msg:
                log.error("TTS unavailable in v2 reel (%s); skipping reel — carousel will still publish", e)
                return None
            v2.notify_failure("Reel", content.topic, e)
            raise
        except Exception as e:
            v2.notify_failure("Reel", content.topic, e)
            raise
    raise RuntimeError(
        "Legacy reel.html template has been removed; a v2 SceneSpec (scene.json) is required."
    )


def _default_music() -> Path | None:
    """brand/config.yaml `reel.music` (a file or folder of mp3s), if set."""
    m = load_brand().get("reel", {}).get("music")
    if not m:
        return None
    p = Path(m) if Path(m).is_absolute() else Path(__file__).resolve().parent.parent / m
    if p.is_dir():
        files = sorted(p.glob("*.mp3"))
        return files[int(time.time() // 86400) % len(files)] if files else None
    return p if p.exists() else None


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Render reel MP4 from content.json")
    ap.add_argument("content_json", type=Path)
    ap.add_argument("--music", type=Path, help="optional background music file")
    ap.add_argument("--voice", help="edge-tts voice (default: next in the brand rotation)")
    ap.add_argument("--dry-run", action="store_true", help="print scenes; render nothing")
    args = ap.parse_args(argv)
    content = Content.model_validate_json(args.content_json.read_text(encoding="utf-8"))
    render_reel(content, args.content_json.parent, args.music or _default_music(), args.dry_run, args.voice)
    return 0


if __name__ == "__main__":
    sys.exit(main())
