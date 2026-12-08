import { createSignal, Show } from "solid-js";
import { Film, LoaderCircle, UploadCloud } from "lucide-solid";
import { toast } from "solid-sonner";

import { Button } from "@/components/ui/button";
import { api, ApiError, uploadBlob } from "@/lib/api";
import { cn } from "@/lib/utils";

export interface UploadedVideoPayload {
  id: string;
  title: string;
  duration: number;
  resolution: string;
  has_audio: boolean;
  silences: Array<{ start: number; end: number; duration: number }>;
  transcript: Array<{ word: string; start: number; end: number }>;
  edit_spec: any;
  stream_url: string;
}

export function VideoDropzone(props: { onCompleted: (data: UploadedVideoPayload) => void }) {
  const [dragOver, setDragOver] = createSignal(false);
  const [uploading, setUploading] = createSignal(false);
  const [progress, setProgress] = createSignal(0);
  const [statusMsg, setStatusMsg] = createSignal("");

  const CHUNK_SIZE = 2 * 1024 * 1024; // 2 MB (keeps base64 payloads < 6 MB Lambda ceiling)

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("video/") && !file.name.match(/\.(mp4|mov|webm)$/i)) {
      toast.error("Please select an MP4, MOV, or WebM video file.");
      return;
    }

    setUploading(true);
    setProgress(5);
    setStatusMsg("Checking video format & duration...");

    try {
      // 1. Client-side probe
      const videoEl = document.createElement("video");
      videoEl.preload = "metadata";
      const blobUrl = URL.createObjectURL(file);
      videoEl.src = blobUrl;

      await new Promise<void>((resolve, reject) => {
        videoEl.onloadedmetadata = () => resolve();
        videoEl.onerror = () => reject(new Error("Unreadable video format"));
      });

      const dur = videoEl.duration || 0;
      URL.revokeObjectURL(blobUrl);

      if (dur > 600) {
        throw new Error("Video duration exceeds 10 minutes. Please trim or pick a shorter clip.");
      }

      const resumeKey = `mintly_video_resume:${file.name}:${file.size}:${file.lastModified}`;
      const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));

      const startSession = async (): Promise<string> => {
        setStatusMsg("Initializing secure upload...");
        const init = await api<{ upload_id: string }>("/api/video-editor/upload/init", {
          method: "POST",
          body: {
            filename: file.name,
            file_size_bytes: file.size,
            title: file.name.replace(/\.[^/.]+$/, ""),
          },
        });
        try {
          localStorage.setItem(resumeKey, JSON.stringify({ upload_id: init.upload_id, next_chunk: 0, chunk_size: CHUNK_SIZE }));
        } catch { /* ignore storage quota errors */ }
        return init.upload_id;
      };

      // 2. Restore saved resume token or initialize a fresh upload session
      let uploadId = "";
      let startChunk = 0;
      try {
        const saved = localStorage.getItem(resumeKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (
            parsed?.upload_id &&
            typeof parsed.next_chunk === "number" &&
            parsed.next_chunk < totalChunks &&
            parsed.chunk_size === CHUNK_SIZE
          ) {
            uploadId = parsed.upload_id;
            startChunk = parsed.next_chunk;
            setStatusMsg(`Resuming upload from chunk ${startChunk + 1} of ${totalChunks}...`);
          }
        }
      } catch { /* ignore malformed resume state */ }

      if (!uploadId) {
        uploadId = await startSession();
      }

      // 3. Upload chunks sequentially with resumable checkpointing
      for (let i = startChunk; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(file.size, start + CHUNK_SIZE);
        const chunkBlob = file.slice(start, end);

        setStatusMsg(`Uploading chunk ${i + 1} of ${totalChunks}...`);
        try {
          await uploadBlob(
            `/api/video-editor/upload/chunk?upload_id=${encodeURIComponent(uploadId)}&chunk_index=${i}&total_chunks=${totalChunks}`,
            chunkBlob
          );
        } catch (chunkErr) {
          // If resumed upload session expired on server, restart cleanly once
          if (startChunk > 0 && chunkErr instanceof ApiError && chunkErr.status === 404) {
            try { localStorage.removeItem(resumeKey); } catch { /* ignore */ }
            uploadId = await startSession();
            startChunk = 0;
            i = -1;
            continue;
          }
          throw chunkErr;
        }

        try {
          localStorage.setItem(resumeKey, JSON.stringify({ upload_id: uploadId, next_chunk: i + 1, chunk_size: CHUNK_SIZE }));
        } catch { /* ignore */ }
        setProgress(Math.round(((i + 1) / totalChunks) * 80));
      }

      // 4. Complete upload and analyze silences
      setStatusMsg("Analyzing pauses and audio track...");
      setProgress(85);
      const finalData = await api<UploadedVideoPayload>("/api/video-editor/upload/complete", {
        method: "POST",
        body: { upload_id: uploadId },
      });
      try { localStorage.removeItem(resumeKey); } catch { /* ignore */ }
      setProgress(100);
      toast.success("Video ready for AI editing!");
      props.onCompleted(finalData);
    } catch (err: any) {
      toast.error(err.message || "Upload failed");
      setUploading(false);
      setProgress(0);
    }
  };

  return (
    <div
      class={cn(
        "relative grid place-items-center rounded-2xl border-2 border-dashed p-10 text-center transition-all",
        dragOver() ? "border-primary bg-primary/5" : "border-border bg-card/40 hover:border-primary/50",
        uploading() && "pointer-events-none opacity-90"
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) handleFile(file);
      }}
    >
      <input
        type="file"
        id="video-file-input"
        class="sr-only"
        accept="video/mp4,video/quicktime,video/webm"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          if (file) handleFile(file);
        }}
      />

      <Show
        when={uploading()}
        fallback={
          <label for="video-file-input" class="grid cursor-pointer place-items-center gap-3">
            <div class="grid size-14 place-items-center rounded-2xl bg-raised ring-1 ring-border shadow-xs">
              <UploadCloud class="size-7 text-primary" />
            </div>
            <div>
              <p class="font-heading font-semibold text-base">Drop your raw video here, or browse</p>
              <p class="text-xs text-muted-foreground mt-1">
                MP4, MOV, or WebM up to 500 MB. Zero credits used during upload.
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" class="mt-2 pointer-events-none">
              <Film class="mr-1.5 size-3.5" /> Select Video File
            </Button>
          </label>
        }
      >
        <div class="grid w-full max-w-md place-items-center gap-3">
          <LoaderCircle class="size-8 animate-spin text-primary" />
          <p class="font-heading font-medium text-sm">{statusMsg()}</p>
          <div class="w-full overflow-hidden rounded-full bg-raised h-2 ring-1 ring-border">
            <div class="h-full bg-primary transition-all duration-300" style={{ width: `${progress()}%` }} />
          </div>
          <span class="font-mono text-xs text-muted-foreground">{progress()}%</span>
        </div>
      </Show>
    </div>
  );
}
