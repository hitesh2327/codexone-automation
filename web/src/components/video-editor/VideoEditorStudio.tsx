import { createSignal, For, Show } from "solid-js";
import { CheckCircle2, Download, Film, LoaderCircle, RotateCcw, Send, Sparkles, Wand2 } from "lucide-solid";
import { toast } from "solid-sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import type { UploadedVideoPayload } from "./VideoDropzone";

export function VideoEditorStudio(props: { video: UploadedVideoPayload; onReset: () => void }) {
  const [editspec, setEditspec] = createSignal(props.video.edit_spec || {});
  const [prompt, setPrompt] = createSignal("");
  const [refining, setRefining] = createSignal(false);
  const [rendering, setRendering] = createSignal(false);
  const [renderedUrl, setRenderedUrl] = createSignal<string | null>(null);
  const [watermarked, setWatermarked] = createSignal<boolean>(false);
  const [safeZone, setSafeZone] = createSignal(true);
  const [queued, setQueued] = createSignal(false);

  const duration = () => props.video.duration;
  const cuts = () => editspec().cuts || [];
  const captions = () => editspec().captions || {};

  const activeCuts = () => cuts().filter((c: any) => c.enabled);
  const savedSec = () => activeCuts().reduce((acc: number, c: any) => acc + (c.duration || 0), 0);
  const estimatedDur = () => Math.max(1, Math.round(duration() - savedSec()));

  const toggleCut = (id: string) => {
    setEditspec((prev: any) => {
      const nextCuts = prev.cuts.map((c: any) => (c.id === id ? { ...c, enabled: !c.enabled } : c));
      return { ...prev, cuts: nextCuts };
    });
  };

  const setCaptionStyle = (style: string) => {
    setEditspec((prev: any) => ({
      ...prev,
      captions: { ...prev.captions, style, enabled: style !== "off" },
    }));
  };

  const handleRefinePrompt = async () => {
    if (!prompt().trim()) return;
    setRefining(true);
    try {
      const data = await api<{ edit_spec: any }>(
        `/api/video-editor/edits/${encodeURIComponent(props.video.id)}/refine-prompt`,
        { method: "POST", body: { prompt: prompt().trim() } }
      );
      setEditspec(data.edit_spec);
      toast.success("Edit plan updated!");
    } catch (err: any) {
      toast.error(err.message || "Prompt refinement failed");
    } finally {
      setRefining(false);
    }
  };

  const handleRender = async () => {
    setRendering(true);
    try {
      const data = await api<{ rendered_video_url: string; watermark: boolean }>(
        `/api/video-editor/edits/${encodeURIComponent(props.video.id)}/render`,
        { method: "POST", body: { edit_spec: editspec() } }
      );
      setRenderedUrl(data.rendered_video_url);
      setWatermarked(data.watermark);
      toast.success("Video rendered successfully!");
    } catch (err: any) {
      toast.error(err.message || "Render failed");
    } finally {
      setRendering(false);
    }
  };

  const handleSendToQueue = async () => {
    try {
      await api(`/api/video-editor/edits/${encodeURIComponent(props.video.id)}/send-to-queue`, {
        method: "POST",
      });
      setQueued(true);
      toast.success("Sent to Posts Approval Queue & Telegram!");
    } catch (err: any) {
      toast.error(err.message || "Could not handoff to queue");
    }
  };

  return (
    <div class="grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] items-start">
      {/* 9:16 Video Player & Safe Zone */}
      <div class="flex flex-col gap-3">
        <div class="relative aspect-[9/16] w-full max-w-[20rem] mx-auto overflow-hidden rounded-2xl border bg-black shadow-lg">
          <video
            src={renderedUrl() || props.video.stream_url}
            controls
            playsinline
            class="h-full w-full object-cover"
          />

          {/* Safe-Zone Overlay (Instagram Reels / YouTube Shorts dead zones) */}
          <Show when={safeZone()}>
            <div
              aria-hidden="true"
              class="pointer-events-none absolute inset-0 border border-wait/40 [background:repeating-linear-gradient(45deg,transparent,transparent_10px,rgba(255,255,255,0.03)_10px,rgba(255,255,255,0.03)_20px)]"
            >
              {/* Top safe zone */}
              <div class="absolute top-0 inset-x-0 h-16 bg-black/40 border-b border-wait/30 text-[10px] font-mono text-wait px-3 py-1 flex items-center justify-between">
                <span>Header zone</span>
              </div>
              {/* Bottom & side safe zone */}
              <div class="absolute bottom-0 inset-x-0 h-28 bg-black/40 border-t border-wait/30 text-[10px] font-mono text-wait px-3 py-1 flex items-end justify-between">
                <span>Safe caption zone</span>
                <span class="text-right">Actions</span>
              </div>
            </div>
          </Show>

          {/* Watermark preview tag */}
          <Show when={watermarked()}>
            <div class="absolute top-4 right-4 rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-mono font-medium text-white/90">
              Made with Mintly
            </div>
          </Show>
        </div>

        <div class="flex items-center justify-between px-1">
          <label class="flex items-center gap-2 cursor-pointer text-xs text-muted-foreground select-none">
            <Checkbox checked={safeZone()} onChange={setSafeZone} />
            <span>Show safe-zone guide</span>
          </label>

          <Button type="button" variant="ghost" size="sm" onClick={props.onReset} class="h-7 text-xs">
            <RotateCcw class="mr-1 size-3" /> New clip
          </Button>
        </div>
      </div>

      {/* Studio Controls */}
      <div class="grid gap-6">
        {/* Header / Timing Summary */}
        <Card>
          <CardHeader class="pb-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle class="text-lg font-heading">{props.video.title}</CardTitle>
                <CardDescription>
                  Raw length: {Math.round(duration())}s · Resolution: {props.video.resolution || "9:16"}
                </CardDescription>
              </div>
              <div class="flex items-center gap-2">
                <Badge variant="outline" class="border-go/40 bg-go/10 font-mono text-go text-xs">
                  Estimated length: {estimatedDur()}s (-{Math.round(savedSec())}s)
                </Badge>
              </div>
            </div>
          </CardHeader>
        </Card>

        {/* AI Prompt Refiner */}
        <Card>
          <CardHeader class="pb-3">
            <CardTitle class="text-sm flex items-center gap-2">
              <Sparkles class="size-4 text-primary" />
              AI Prompt Refiner
            </CardTitle>
            <CardDescription class="text-xs">
              Tell Mintly how to shape this clip (e.g., "Make it punchy and cut awkward pauses"). Every edit is shown as an inspectable checklist below.
            </CardDescription>
          </CardHeader>
          <CardContent class="grid gap-3">
            <div class="flex gap-2">
              <Input
                value={prompt()}
                onInput={(e) => setPrompt(e.currentTarget.value)}
                placeholder="e.g. Make it punchy, zoom in on key mistakes..."
                class="text-xs"
              />
              <Button size="sm" onClick={handleRefinePrompt} disabled={refining() || !prompt().trim()}>
                {refining() ? <LoaderCircle class="size-3.5 animate-spin" /> : <Wand2 class="mr-1.5 size-3.5" />}
                Refine Plan
              </Button>
            </div>

            {/* Quick Caption Presets */}
            <div class="grid gap-1.5 pt-2">
              <span class="text-xs font-medium text-muted-foreground">Caption Style:</span>
              <div class="flex flex-wrap gap-2">
                <For each={["kinetic", "clean", "serif", "off"]}>
                  {(style) => {
                    const active = () => captions().style === style || (style === "off" && !captions().enabled);
                    return (
                      <Button
                        type="button"
                        size="sm"
                        variant={active() ? "default" : "outline"}
                        onClick={() => setCaptionStyle(style)}
                        class="h-7 text-xs capitalize"
                      >
                        {style === "kinetic" ? "Bold Kinetic" : style === "clean" ? "Minimal Clean" : style === "serif" ? "Editorial Serif" : "Off"}
                      </Button>
                    );
                  }}
                </For>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Inspectable Edit Checklist */}
        <Card>
          <CardHeader class="pb-3">
            <CardTitle class="text-sm">Inspectable Edit Checklist ({activeCuts().length} cuts active)</CardTitle>
            <CardDescription class="text-xs">
              Toggle any cut or zoom on or off before rendering. Zero render credits burned while previewing.
            </CardDescription>
          </CardHeader>
          <CardContent class="grid gap-2 max-h-56 overflow-y-auto pr-1">
            <Show
              when={cuts().length > 0}
              fallback={<p class="py-4 text-center text-xs text-muted-foreground">No dead air silences detected in this clip.</p>}
            >
              <For each={cuts()}>
                {(cut: any) => (
                  <label class="flex items-center justify-between rounded-lg border bg-sunken/40 px-3 py-2 text-xs cursor-pointer hover:bg-sunken">
                    <div class="flex items-center gap-2.5">
                      <Checkbox checked={cut.enabled} onChange={() => toggleCut(cut.id)} />
                      <span class="font-mono text-muted-foreground">{cut.reason}</span>
                    </div>
                    <span class="font-mono text-[11px] tabular-nums text-foreground/80">
                      {cut.start.toFixed(1)}s – {cut.end.toFixed(1)}s
                    </span>
                  </label>
                )}
              </For>
            </Show>
          </CardContent>
        </Card>

        {/* Actions Bar */}
        <div class="flex flex-wrap items-center justify-between gap-3 pt-2">
          <Button
            type="button"
            onClick={handleRender}
            disabled={rendering()}
            class="min-w-36 gap-1.5"
          >
            {rendering() ? <LoaderCircle class="size-4 animate-spin" /> : <Film class="size-4" />}
            {rendering() ? "Rendering Reel…" : renderedUrl() ? "Re-Render Video" : "Render Final Reel"}
          </Button>

          <Show when={renderedUrl()}>
            <div class="flex items-center gap-2">
              <a
                href={renderedUrl()!}
                download="mintly_edited_reel.mp4"
                class="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-3 text-xs font-medium hover:bg-accent"
              >
                <Download class="mr-1.5 size-3.5" /> Download MP4
              </a>

              <Button
                type="button"
                variant="default"
                onClick={handleSendToQueue}
                disabled={queued()}
                class="gap-1.5 bg-go hover:bg-go/90 text-white"
              >
                {queued() ? <CheckCircle2 class="size-3.5" /> : <Send class="size-3.5" />}
                {queued() ? "Queued in Posts!" : "Send to Approval Queue"}
              </Button>
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}
