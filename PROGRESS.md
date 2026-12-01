# PROGRESS.md — User-Recorded Video Upload & AI Editor (`MNT-1600`)

## Status Summary
- **Active Sprint**: `MNT-1600`
- **Current Milestone**: Milestone 4 (Verification & PR Readiness)
- **Branch**: `feat/user-video-editor`
- **Pod**: Peter Parker (Dev), Carol Danvers (Dev), Natasha Romanoff (QA), Tony Stark (TL)

---

## 4-Milestone Sequential Execution Roadmap

### Milestone 1: UI Shell & Client Pre-Check 🟢 DONE
- [x] **M1.1**: Create `Upload & Edit Video` studio tab inside `web/src/pages/Generate.tsx` and quick action button.
- [x] **M1.2**: Implement `VideoDropzone` component with drag-and-drop, client-side metadata check (duration, size, resolution, audio track).
- [x] **M1.3**: Implement `EditorStudio` component with side-by-side proxy video player, kinetic safe-zone overlay, and preset controls.
- **Verification Gate M1**:
  - `npm run build --prefix web` passes with 0 TypeScript errors.
  - Interactive file dropzone and preview player render cleanly in browser.

---

### Milestone 2: Database, Quota & Resumable Upload 🟢 DONE
- [x] **M2.1**: Database model `user_video_edits` in `src/db/` for tracking upload sessions, chunk metadata, transcript, edit spec, and render status.
- [x] **M2.2**: Backend endpoints in `api/app/routes/video_editor.py`:
  - `POST /api/video-editor/upload/init` (plan quota validation, pre-upload checks).
  - `POST /api/video-editor/upload/chunk` (5MB multipart chunks, resumable with offset tracking).
  - `POST /api/video-editor/upload/complete` (file assembly, container & audio validation).
- [x] **M2.3**: Client-side chunked upload manager with `localStorage` resume token and CSRF-safe API calls.
- **Verification Gate M2**:
  - Automated integration tests verify chunked upload, network interruption simulation, and file reassembly.
  - 0 credits deducted during upload/pause.

---

### Milestone 3: Core AI Engine (Silence/VAD & Prompt Refiner & Cloud Render) 🟢 DONE
- [x] **M3.1**: Silence & Voice Activity Detection (VAD) audio extractor generating dead-air markers (`>0.45s`) and word timestamps.
- [x] **M3.2**: AI Prompt Refiner endpoint (`POST /api/video-editor/edits/{id}/refine-prompt`) that converts user instructions into an inspectable, toggleable `EditSpec` checklist.
- [x] **M3.3**: FFmpeg/moviepy deterministic video compositor:
  - Cuts unselected silences / filler intervals.
  - Applies punch-in scale transforms on key emphasis beats.
  - Burns styled kinetic captions with safe-zone clearance.
  - Applies `"Made with Mintly"` watermark for free users; clean for paid subscribers.
- **Verification Gate M3**:
  - `pytest api/tests/test_video_editor.py` passes all unit and integration tests.
  - Unchecking an item in the `EditSpec` removes the cut/zoom from the rendered output.

---

### Milestone 4: Polish, Tests & Production Live Integration 🟡 IN PROGRESS
- [x] **M4.1**: Direct pipeline handoff: clicking "Send to Approval Queue" creates a `Post` (`kind="reel"`), queues Telegram approval card, and enables Instagram Reels & YouTube Shorts publishing.
- [x] **M4.2**: Full edge-case test suite:
  - Corrupt video file handling.
  - Video without audio track.
  - Network drop at 50% chunk upload.
  - Render failure auto-refund.
  - Inline caption typo fix fast path (`<15s` re-burn).
- [x] **M4.3**: Anti-slop UI audit (0 internal tech terms in DOM).
- **Verification Gate M4**:
  - Full backend test suites (`api/tests`: 449 passed, `tests/`: 399 passed, `api-automation/tests`: 21 passed).
  - Full frontend test suite (`npm test --prefix web`) passes 100%.
  - Pending: clean git commit, PR review & merge to `main`, and production deployment.
