# SPEC.md — User-Recorded Video Upload & AI Editor Flow (`MNT-1600`)

## 1. Overview & Vision
Empower creators to upload raw talking-head, screen-walkthrough, or product-demo recordings (MP4/MOV/WebM up to 500 MB) directly into Mintly and have AI automatically:
1. Detect and trim dead-air silences and filler words (`um`, `uh`).
2. Generate word-level aligned kinetic captions with safe-zone clearance for Instagram Reels & YouTube Shorts.
3. Apply structured, inspectable AI prompt edits (e.g., punch-in zooms on key lines, emphasis cuts) via an inspectable toggleable checklist (`EditSpec`).
4. Enable zero-credit instant browser proxy preview and inline typo fixes without full cloud re-renders.
5. Render clean, deterministic 9:16 export video and hand off directly to Mintly's Approval Queue (Telegram bot + `/posts` desk) for 1-click scheduling/publishing to Instagram Reels and YouTube Shorts or watermarked/clean MP4 download.

---

## 2. Staffing & Marvel 23-Member Pod Allocation
- **Lead Developer (Frontend & UI/UX)**: Peter Parker (`CDX-014`, 8 yrs exp)
- **Lead Developer (Backend & Video Engine)**: Carol Danvers (`CDX-016`, 8 yrs exp)
- **Full-Spectrum QA Engineer**: Natasha Romanoff (`CDX-009`, 15+ yrs exp)
- **Tech Leads & Architecture Reviewers**: Tony Stark (`CDX-005`) & Steve Rogers (`CDX-006`)
- **Product & Business Analysts**: Wanda Maximoff (`CDX-013`) & Vision (`CDX-012`)

---

## 3. Tech Stack & Architecture
- **Frontend**: SolidJS + Kobalte UI + Lucide Icons + Tailwind CSS v4 (`web/src/components/video-editor/`)
- **Backend API**: FastAPI (`api/app/routes/video_editor.py`), Pydantic models, SQLite / PostgreSQL schema (`src/db/models.py`)
- **Audio/Video Processing**:
  - Silence Detection / VAD: `pydub` / `scipy` / `webrtcvad` / `ffmpeg` silenceremove analysis
  - ASR / Transcription: Lightweight Whisper / Gemini Flash Audio ASR adapter with word timestamps
  - Video Compositing & Burn Pass: `ffmpeg-python` / `moviepy` with kinetic subtitle burn and safe-zone margin offsets
- **Storage**: Local temporary chunk buffer + Cloudinary / S3 presigned asset storage

---

## 4. Exactly 3 Non-Negotiable MVP Features
1. **Chunked Resumable Upload with Client Pre-Check**:
   - Drag-and-drop MP4/MOV/WebM with client-side probe (duration, resolution, audio track presence).
   - 5 MB chunked upload endpoint with pause/resume support surviving network drops.
   - 0 render quota burned during upload or analysis.
2. **Interactive Silence & Transcript Map with Two-Mode Studio**:
   - Word-level transcript with clickable dead air (`>0.45s`) markers and filler words (`um`, `uh`).
   - Quick presets (Bold Kinetic, Minimal Clean, Editorial Serif, Off) + safe-zone guide overlay.
   - AI Prompt Refiner (e.g. *"make it punchy, zoom in on key points"*) yielding an inspectable, toggleable `EditSpec` checklist with exact timestamps.
3. **Deterministic Cloud Render & Seamless Mintly Pipeline Handoff**:
   - FFmpeg rendering engine cutting selected pauses, applying zoom effects, and burning timed subtitles.
   - Watermark rule: watermark-free for active subscribers/admins; `"Made with Mintly"` watermark for free users.
   - Direct integration with Mintly's `Post` (`kind="reel"`) queue for Telegram approval and Instagram/YouTube multi-platform publishing.

---

## 5. Banned Patterns & Guardrails
- ❌ No blind credit burn before render preview.
- ❌ No black-box AI edits: every cut/zoom must have a toggleable timestamp in the checklist.
- ❌ No infrastructure names leaked to customer UI (`FFmpeg`, `Whisper`, `Cloudinary`, `VAD`, `EditSpec`).
- ❌ No full cloud re-render required for caption typo fixes.
