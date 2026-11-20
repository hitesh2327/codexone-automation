import { createEffect, createSignal, For, onCleanup, Show } from "solid-js";
import {
  ArrowUpRight, CalendarClock, Check, Copy, Download, FileArchive, ImageDown, LoaderCircle, RefreshCw, RotateCcw, Send, Undo2, X,
} from "lucide-solid";
import { toast } from "solid-sonner";

import { GeneratedBy } from "@/components/generated-by";
import { StatusBadge } from "@/components/status-badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api";
import {
  approveItem, editItem, formatIST, fromISTInput, KIND_LABEL, noticeOf, PLATFORM_LABEL, publishNow, regenerateItems,
  rejectItem, retryItem, scheduleItem, STATUS_LABEL, toISTInput, type Group, type Item, type Kind, type Platform,
} from "@/lib/posts";
import { cn, safeHref } from "@/lib/utils";

const CAPTION_MAX = 2200;
const YT_TITLE_MAX = 100;
const MONO = "text-xs font-medium text-muted-foreground";

function errorMessage(e: unknown) {
  return e instanceof ApiError ? e.message : "Something went wrong. Please try again.";
}

type TargetBox = { key: string; label: string; sub: string; item: Item | null; platform: Platform };

/** label ....... value, the ledger row used across the product */
function Ledger(props: { rows: [string, any][] }) {
  return (
    <dl class="grid gap-2 text-sm">
      <For each={props.rows}>
        {([k, v]) => (
          <div class="flex items-baseline gap-2">
            <dt class="shrink-0 font-mono text-xs text-muted-foreground">{k}</dt>
            <span aria-hidden="true" class="leader" />
            <dd class="min-w-0 text-right break-words">{v}</dd>
          </div>
        )}
      </For>
    </dl>
  );
}

/** Characters used against a limit: a number and a hairline meter that turns red past the limit. */
function Counter(props: { used: number; max: number }) {
  const over = () => props.used > props.max;
  return (
    <span class="flex items-center gap-2">
      <span aria-hidden="true" class="relative h-[3px] w-14 overflow-hidden rounded-full bg-border">
        <span
          class={cn("absolute inset-y-0 left-0 rounded-full", over() ? "bg-bad" : props.used / props.max > 0.9 ? "bg-wait" : "bg-muted-foreground/60")}
          style={{ width: `${Math.min(100, (props.used / props.max) * 100)}%` }}
        />
      </span>
      <span class={cn("font-mono text-[11px] tabular-nums", over() ? "text-bad" : "text-muted-foreground")}>
        {props.used} / {props.max}
      </span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Platform results (links, errors, retry)
// ---------------------------------------------------------------------------
function PlatformResults(props: { item: Item; publishingEnabled: boolean; onChanged: () => void }) {
  const [busy, setBusy] = createSignal<Platform | null>(null);
  const entries = () => props.item.allowed_targets.map((p) => [p, props.item.platforms[p]] as const);

  async function retry(p: Platform) {
    setBusy(p);
    try {
      const notice = noticeOf(await retryItem(props.item.id, p));
      if (notice) toast.warning(notice);
      else toast.success(`Retrying ${PLATFORM_LABEL[p]}…`);
      props.onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Show when={entries().some(([, r]) => !!r) || props.item.error}>
      <section aria-label="Results by platform" class="divide-y divide-border rounded-lg border border-border">
        <For each={entries()}>
          {([p, r]) => (
            <Show when={r}>
              <div class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
                <span class={cn("size-1.5 shrink-0 rounded-full", r!.status === "published" ? "bg-ok" : r!.status === "failed" ? "bg-bad" : "bg-muted-foreground/60")} aria-hidden="true" />
                <span class="w-20 shrink-0 font-medium">{PLATFORM_LABEL[p]}</span>
                <Show when={r!.status === "published"}>
                  <span class="text-ok">Published{r!.privacy && r!.privacy !== "public" ? ` · ${r!.privacy}` : ""}</span>
                  <Show when={safeHref(r!.url)}>
                    <a href={safeHref(r!.url)} target="_blank" rel="noreferrer" class="ml-auto inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
                      Open <ArrowUpRight class="size-3.5" aria-hidden="true" />
                    </a>
                  </Show>
                </Show>
                <Show when={r!.status === "skipped"}>
                  <span class="text-muted-foreground">Skipped: {r!.error}</span>
                </Show>
                <Show when={r!.status === "failed"}>
                  <span class="min-w-0 flex-1 break-words text-bad">Failed: {r!.error}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!props.publishingEnabled || busy() !== null}
                    onClick={() => retry(p)}
                    title={props.publishingEnabled ? undefined : "Publishing is turned off in this environment"}
                  >
                    {busy() === p ? <LoaderCircle class="animate-spin" /> : <RotateCcw />}
                    Retry
                  </Button>
                </Show>
              </div>
            </Show>
          )}
        </For>
        <Show when={props.item.error && !Object.values(props.item.platforms).some((r) => r?.status === "failed")}>
          <p class="px-4 py-3 text-sm text-bad">{props.item.error}</p>
        </Show>
      </section>
    </Show>
  );
}

// ---------------------------------------------------------------------------
// Caption + hashtags editor (per item)
// ---------------------------------------------------------------------------
function CaptionEditor(props: { item: Item; onSaved: () => void }) {
  const [caption, setCaption] = createSignal(props.item.caption);
  const [tags, setTags] = createSignal(props.item.hashtags.join(" "));
  const [saving, setSaving] = createSignal(false);

  createEffect(() => {
    setCaption(props.item.caption);
    setTags(props.item.hashtags.join(" "));
  });

  const dirty = () => caption() !== props.item.caption || tags().trim() !== props.item.hashtags.join(" ");
  const length = () => caption().trim().length + (tags().trim() ? 2 + tags().trim().length : 0);

  async function save() {
    setSaving(true);
    try {
      await editItem(props.item.id, { caption: caption(), hashtags: tags().split(/[\s,]+/).filter(Boolean) });
      toast.success("Caption saved");
      props.onSaved();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div class="grid gap-4">
      <div class="grid gap-2">
        <div class="flex items-center justify-between gap-3">
          <Label for={`caption-${props.item.id}`} class={MONO}>Caption</Label>
          <Counter used={length()} max={CAPTION_MAX} />
        </div>
        <Textarea
          id={`caption-${props.item.id}`}
          value={caption()}
          onInput={(e) => setCaption(e.currentTarget.value)}
          disabled={!props.item.editable || saving()}
          class="min-h-36 text-sm leading-relaxed"
        />
      </div>
      <div class="grid gap-2">
        <Label for={`tags-${props.item.id}`} class={MONO}>Hashtags</Label>
        <Input
          id={`tags-${props.item.id}`}
          value={tags()}
          onInput={(e) => setTags(e.currentTarget.value)}
          disabled={!props.item.editable || saving()}
          placeholder="#coding #dsa"
          class="font-mono text-xs text-primary md:text-xs"
        />
      </div>
      <Show when={props.item.editable}>
        <div class="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={save} disabled={!dirty() || saving() || length() > CAPTION_MAX}>
            {saving() ? <LoaderCircle class="animate-spin" /> : <Check />}
            Save caption
          </Button>
          <Button size="sm" variant="ghost" disabled={!dirty() || saving()} onClick={() => { setCaption(props.item.caption); setTags(props.item.hashtags.join(" ")); }}>
            <Undo2 />
            Discard
          </Button>
          <Show when={dirty()}>
            <span class="font-mono text-[11px] text-wait">unsaved</span>
          </Show>
        </div>
      </Show>
    </div>
  );
}

// ---------------------------------------------------------------------------
// YouTube title / description (reels)
// ---------------------------------------------------------------------------
function YouTubeEditor(props: { item: Item; onSaved: () => void }) {
  const yt = () => props.item.youtube!;
  const [title, setTitle] = createSignal(yt().title);
  const [description, setDescription] = createSignal(yt().description);
  const [saving, setSaving] = createSignal(false);

  createEffect(() => {
    setTitle(yt().title);
    setDescription(yt().description);
  });

  const dirty = () => title() !== yt().title || description() !== yt().description;

  async function save(body: { yt_title?: string; yt_description?: string }, message: string) {
    setSaving(true);
    try {
      await editItem(props.item.id, body);
      toast.success(message);
      props.onSaved();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby={`yt-h-${props.item.id}`} class="grid gap-4 border-t border-dashed border-border pt-6">
      <div>
        <h3 id={`yt-h-${props.item.id}`} class="font-heading text-base font-semibold tracking-tight">YouTube Short</h3>
        <p class="text-xs text-muted-foreground">Title and description for YouTube. Leave them automatic to follow the caption.</p>
      </div>
      <div class="grid gap-2">
        <div class="flex items-center justify-between gap-2">
          <Label for={`yt-title-${props.item.id}`} class={MONO}>
            YouTube title {!yt().title_is_custom && <span class="ml-1.5 rounded-[3px] border border-border px-1 py-px font-mono text-[9px] tracking-[0.12em] normal-case text-muted-foreground">automatic</span>}
          </Label>
          <Counter used={title().length} max={YT_TITLE_MAX} />
        </div>
        <Input id={`yt-title-${props.item.id}`} value={title()} onInput={(e) => setTitle(e.currentTarget.value)} disabled={!props.item.editable || saving()} />
      </div>
      <div class="grid gap-2">
        <Label for={`yt-desc-${props.item.id}`} class={MONO}>
          YouTube description {!yt().description_is_custom && <span class="ml-1.5 rounded-[3px] border border-border px-1 py-px font-mono text-[9px] tracking-[0.12em] normal-case text-muted-foreground">automatic</span>}
        </Label>
        <Textarea id={`yt-desc-${props.item.id}`} value={description()} onInput={(e) => setDescription(e.currentTarget.value)} disabled={!props.item.editable || saving()} class="min-h-32 text-sm" />
      </div>
      <p class="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span class="font-mono">Tags:</span>
        <Show when={yt().tags.length} fallback={<span>none</span>}>
          <For each={yt().tags}>
            {(t, i) => (
              <>
                <Show when={i() > 0}><span aria-hidden="true">·</span></Show>
                <span class="font-mono text-foreground/80">{t}</span>
              </>
            )}
          </For>
        </Show>
      </p>
      <Show when={props.item.editable}>
        <div class="flex flex-wrap gap-2">
          <Button size="sm" disabled={!dirty() || saving() || title().length > YT_TITLE_MAX} onClick={() => save({ yt_title: title(), yt_description: description() }, "YouTube details saved")}>
            {saving() ? <LoaderCircle class="animate-spin" /> : <Check />}
            Save YouTube details
          </Button>
          <Show when={yt().title_is_custom || yt().description_is_custom}>
            <Button size="sm" variant="ghost" disabled={saving()} onClick={() => save({ yt_title: "", yt_description: "" }, "Back to automatic title and description")}>
              <RotateCcw />
              Use automatic
            </Button>
          </Show>
        </div>
      </Show>
    </section>
  );
}

function Feedback(props: { text: string }) {
  return (
    <blockquote class="border-l-2 border-ai/70 py-0.5 pl-3 text-sm">
      <span class={cn(MONO, "mb-1 block text-[10px]")}>Feedback applied</span>
      {props.text}
    </blockquote>
  );
}

function DownloadBar(props: { item: Item; kind: "reel" | "carousel" | "image" }) {
  const [copying, setCopying] = createSignal(false);

  const fullCaption = () => [props.item.caption, props.item.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")]
    .filter(Boolean)
    .join("\n\n");

  const copyCaption = async () => {
    try {
      await navigator.clipboard.writeText(fullCaption());
      setCopying(true);
      toast.success("Caption copied to clipboard");
      setTimeout(() => setCopying(false), 2000);
    } catch {
      toast.error("Could not copy caption");
    }
  };

  return (
    <div class="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-sunken/40 p-2.5 text-xs">
      <span class="font-mono text-muted-foreground mr-1">Download:</span>
      <Show when={props.kind === "reel" && props.item.media.reel}>
        <a
          href={`/api/posts/${props.item.id}/download-media?asset=reel`}
          download=""
          class={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <Download class="size-3.5 mr-1" /> MP4 Video
        </a>
        <Show when={props.item.media.cover}>
          <a
            href={`/api/posts/${props.item.id}/download-media?asset=cover`}
            download=""
            class={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <ImageDown class="size-3.5 mr-1" /> Cover
          </a>
        </Show>
      </Show>
      <Show when={props.kind === "carousel"}>
        <a
          href={`/api/posts/${props.item.id}/download-zip`}
          download=""
          class={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <FileArchive class="size-3.5 mr-1" /> Download ZIP (.zip)
        </a>
      </Show>
      <Show when={props.kind === "image" && props.item.media.image_reel}>
        <a
          href={`/api/posts/${props.item.id}/download-media?asset=image_reel`}
          download=""
          class={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <Download class="size-3.5 mr-1" /> Video Reel
        </a>
      </Show>
      <Button variant="ghost" size="sm" onClick={copyCaption} class="ml-auto">
        <Show when={copying()} fallback={<Copy class="size-3.5 mr-1" />}>
          <Check class="size-3.5 mr-1 text-good" />
        </Show>
        {copying() ? "Copied" : "Copy Caption"}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The panel
// ---------------------------------------------------------------------------
export function PostPanel(props: {
  group: Group | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
  publishingEnabled: boolean;
}) {
  const reel = () => props.group?.items.reel ?? null;
  const carousel = () => props.group?.items.carousel ?? null;
  const image = () => props.group?.items.image ?? null;
  const [busy, setBusy] = createSignal<string | null>(null);
  const [confirm, setConfirm] = createSignal<"publish" | "reject" | null>(null);
  const [scheduleOpen, setScheduleOpen] = createSignal(false);
  const [scheduleAt, setScheduleAt] = createSignal("");
  const [regenOpen, setRegenOpen] = createSignal(false);
  const [feedback, setFeedback] = createSignal("");
  let sheetEl: HTMLDivElement | undefined;

  createEffect(() => {
    if (!props.open) {
      sheetEl?.querySelectorAll("video").forEach((v) => v.pause());
      return;
    }
    const onVisibilityChange = () => {
      if (document.hidden) {
        sheetEl?.querySelectorAll("video").forEach((v) => v.pause());
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    onCleanup(() => document.removeEventListener("visibilitychange", onVisibilityChange));
  });

  const boxes = (): TargetBox[] => [
    { key: "ig-reel", label: "IG Reel", sub: "Instagram", item: reel(), platform: "ig" },
    ...(image()
      ? [{ key: "ig-image", label: "IG Image reel", sub: "Instagram", item: image(), platform: "ig" } as TargetBox]
      : [{ key: "ig-carousel", label: "IG Carousel", sub: "Instagram", item: carousel(), platform: "ig" } as TargetBox]),
    { key: "yt-short", label: "YT Short", sub: "YouTube", item: reel(), platform: "yt" },
  ];

  const items = () => [reel(), carousel(), image()].filter(Boolean) as Item[];
  const decidable = () => items().filter((i) => i.can.approve);
  const rejectable = () => items().filter((i) => i.can.reject);
  const regenable = () => items().filter((i) => i.can.regen);
  const second = (): Kind => (image() ? "image" : "carousel");

  const plan = () => decidable().map((i) => ({ item: i, targets: i.targets })).filter((p) => p.targets.length);

  async function run(label: string, fn: () => Promise<unknown>, success: string) {
    setBusy(label);
    try {
      const notice = noticeOf(await fn());
      if (notice) toast.warning(notice);
      else toast.success(success);
      props.onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
      props.onChanged();
    } finally {
      setBusy(null);
    }
  }

  async function toggleTarget(box: TargetBox, checked: boolean) {
    const it = box.item;
    if (!it) return;
    const next = checked ? [...new Set([...it.targets, box.platform])] : it.targets.filter((t) => t !== box.platform);
    await run(`target-${box.key}`, () => editItem(it.id, { targets: next }), `${box.label} ${checked ? "on" : "off"}`);
  }

  const approveAll = () =>
    run("approve", () => Promise.all(decidable().map((i) => approveItem(i.id))), "Approved — it will post at its scheduled time");

  const publishAll = () =>
    run("publish", () => Promise.all(decidable().map((i) => publishNow(i.id))), "Publishing started");

  const rejectAll = () =>
    run("reject", () => Promise.all(rejectable().map((i) => rejectItem(i.id))), "Rejected");

  const scheduleAll = () =>
    run("schedule", () => Promise.all(decidable().map((i) => scheduleItem(i.id, fromISTInput(scheduleAt())))),
      `Scheduled for ${formatIST(fromISTInput(scheduleAt()))} IST`).then(() => setScheduleOpen(false));

  const doRegen = (scope: "content" | Kind, fb: string = feedback()) => {
    const ids = scope === "content" ? regenable().map((i) => i.id)
      : regenable().filter((i) => i.kind === scope).map((i) => i.id);
    if (!ids.length) return;
    run("regen", () => regenerateItems(ids, fb), "Regeneration requested — new previews will follow")
      .then(() => { setRegenOpen(false); setFeedback(""); });
  };

  const bothRegenable = () => regenable().length === 2;

  const why = () => !plan().length
    ? decidable().length
      ? "Pick at least one platform under “Post to” to approve, schedule or publish."
      : `Nothing to approve: ${items().map((i) => `${i.kind} ${STATUS_LABEL[i.status].toLowerCase().replace(/…$/, "")}`).join(", ")}.`
    : null;

  return (
    <Show when={props.group}>
      <Sheet open={props.open} onOpenChange={props.onOpenChange}>
        <SheetContent
          side="right"
          ref={sheetEl}
          class="gap-0 overflow-y-auto p-0 outline-none data-[side=right]:w-full data-[side=right]:sm:max-w-2xl"
        >
          <SheetHeader class="gap-3 border-b border-border px-5 pt-7 pb-5 pr-14 sm:px-7">
            <span aria-hidden="true" class="amber-rule" />
            <SheetTitle class="font-heading text-xl leading-snug text-balance sm:text-2xl">{props.group!.topic}</SheetTitle>
            <SheetDescription class="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs">
              <span class="text-foreground/85">{props.group!.category}</span>
              <span aria-hidden="true" class="text-border">/</span>
              <span class="inline-flex items-center gap-1.5"><CalendarClock class="size-3.5" aria-hidden="true" />{formatIST(props.group!.publish_at)} IST</span>
              <Show when={props.group!.versions > 1}>
                <span aria-hidden="true" class="text-border">/</span>
                <span>version {props.group!.versions}</span>
              </Show>
              <GeneratedBy groupId={props.group!.group_id} />
            </SheetDescription>
          </SheetHeader>

          {/* the decision: primary on the left, quiet and destructive set apart on the right */}
          <section aria-label="Actions" class="z-10 grid gap-2.5 border-b border-border bg-background/95 px-5 py-4 backdrop-blur sm:sticky sm:top-0 sm:px-7">
            <div class="flex flex-wrap items-center gap-2">
              <Button onClick={approveAll} disabled={!plan().length || busy() !== null}>
                {busy() === "approve" ? <LoaderCircle class="animate-spin" /> : <Check />}
                Approve
              </Button>
              <Button
                variant="outline"
                disabled={!plan().length || busy() !== null}
                onClick={() => { setScheduleAt(toISTInput(props.group!.publish_at)); setScheduleOpen(true); }}
              >
                <CalendarClock />
                Schedule
              </Button>
              <Button
                variant="secondary"
                onClick={() => setConfirm("publish")}
                disabled={!plan().length || !props.publishingEnabled || busy() !== null}
                title={props.publishingEnabled ? undefined : "Publishing is turned off in this environment"}
              >
                {busy() === "publish" ? <LoaderCircle class="animate-spin" /> : <Send />}
                Publish now
              </Button>
              <span aria-hidden="true" class="mx-1 hidden h-6 w-px bg-border sm:block" />
              <div class="flex gap-1 max-sm:w-full">
                <Button
                  variant="ghost"
                  disabled={!regenable().length || busy() !== null}
                  onClick={() => bothRegenable() ? setRegenOpen(true) : doRegen(regenable()[0]?.kind ?? "content", "")}
                >
                  {busy() === "regen" ? <LoaderCircle class="animate-spin" /> : <RefreshCw />}
                  Regenerate
                </Button>
                <Button
                  variant="ghost"
                  class="text-bad hover:bg-bad/10 hover:text-bad"
                  disabled={!rejectable().length || busy() !== null}
                  onClick={() => setConfirm("reject")}
                >
                  <X />
                  Reject
                </Button>
              </div>
            </div>
            <Show when={why() || !props.publishingEnabled}>
              <div class="grid gap-0.5 text-xs text-muted-foreground">
                <Show when={why()}><p>{why()}</p></Show>
                <Show when={!props.publishingEnabled}><p>Publishing is turned off in this environment (PUBLISH_ENABLED=false).</p></Show>
              </div>
            </Show>
          </section>

          <div class="grid gap-8 px-5 py-6 sm:px-7">
            {/* platforms */}
            <section aria-labelledby="platforms-h" class="grid gap-3">
              <h3 id="platforms-h" class={MONO}>Post to</h3>
              <div class="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
                <For each={boxes()}>
                  {(b) => {
                    const disabled = () => !b.item || !b.item.editable || busy() !== null;
                    const checked = () => !!b.item && b.item.targets.includes(b.platform);
                    return (
                      <label
                        class="relative flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm transition-colors duration-(--dur-fast) hover:border-rule has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-55 has-[[data-state=checked]]:border-primary/55 has-[[data-state=checked]]:bg-primary/[0.07]"
                      >
                        <Checkbox aria-label={b.label} checked={checked()} disabled={disabled()} onChange={(v) => toggleTarget(b, v)} />
                        <span class="grid leading-tight">
                          <span class="font-medium">{b.label}</span>
                          <span class="text-xs text-muted-foreground">{b.item ? b.sub : "not in this post"}</span>
                        </span>
                        <Show when={busy() === `target-${b.key}`}>
                          <LoaderCircle class="ml-auto size-3.5 animate-spin text-muted-foreground" aria-hidden="true" />
                        </Show>
                      </label>
                    );
                  }}
                </For>
              </div>
            </section>

            <Tabs
              value={reel() ? "reel" : image() ? "image" : "carousel"}
              class="gap-6"
              onChange={() => {
                sheetEl?.querySelectorAll("video").forEach((v) => v.pause());
              }}
            >
              <TabsList class="w-full justify-start">
                <Show when={reel()}>
                  <TabsTrigger value="reel" class="flex-none">
                    Reel <StatusBadge status={reel()!.status} short class="ml-1.5 max-[360px]:hidden" />
                  </TabsTrigger>
                </Show>
                <Show when={carousel()}>
                  <TabsTrigger value="carousel" class="flex-none">
                    Carousel <StatusBadge status={carousel()!.status} short class="ml-1.5 max-[360px]:hidden" />
                  </TabsTrigger>
                </Show>
                <Show when={image()}>
                  <TabsTrigger value="image" class="flex-none">
                    Image reel <StatusBadge status={image()!.status} short class="ml-1.5 max-[360px]:hidden" />
                  </TabsTrigger>
                </Show>
              </TabsList>

              <Show when={reel()}>
                <TabsContent value="reel" class="grid gap-7">
                  <PlatformResults item={reel()!} publishingEnabled={props.publishingEnabled} onChanged={props.onChanged} />
                  <DownloadBar item={reel()!} kind="reel" />
                  <div class="grid gap-6 sm:grid-cols-[minmax(0,14rem)_1fr]">
                    <div class="relative mx-auto w-full max-w-56">
                      <Show when={reel()!.media.reel} fallback={<div class="grid aspect-[9/16] place-items-center rounded-[18px] border border-dashed border-rule bg-sunken font-mono text-xs text-muted-foreground">No video</div>}>
                        <video
                          src={safeHref(reel()!.media.reel, true)}
                          poster={safeHref(reel()!.media.cover, true)}
                          controls
                          playsinline
                          preload="metadata"
                          class="aspect-[9/16] w-full rounded-[18px] border border-rule bg-sunken object-cover"
                        />
                      </Show>
                    </div>
                    <div class="grid content-start gap-5">
                      <Ledger rows={[
                        ["Voice", reel()!.voice ? reel()!.voice.split("-")[2]?.replace(/Multilingual|Neural/g, "") : "—"],
                        ["Version", `v${reel()!.version}`],
                        ["Created", `${formatIST(reel()!.created_at)} IST`],
                        ["Slot", `${formatIST(reel()!.publish_at)} IST`],
                      ]} />
                      <Show when={reel()!.feedback}>
                        <Feedback text={reel()!.feedback!} />
                      </Show>
                    </div>
                  </div>
                  <CaptionEditor item={reel()!} onSaved={props.onChanged} />
                  <Show when={reel()!.youtube}>
                    <YouTubeEditor item={reel()!} onSaved={props.onChanged} />
                  </Show>
                </TabsContent>
              </Show>

              <Show when={carousel()}>
                <TabsContent value="carousel" class="grid gap-7">
                  <PlatformResults item={carousel()!} publishingEnabled={props.publishingEnabled} onChanged={props.onChanged} />
                  <DownloadBar item={carousel()!} kind="carousel" />
                  <div class="grid gap-2">
                    <p class={MONO}>{(carousel()!.media.carousel ?? []).length} slides</p>
                    <div class="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-3 sm:-mx-7 sm:px-7" aria-label="Carousel slides" role="list">
                      <For each={carousel()!.media.carousel ?? []}>
                        {(url, i) => (
                          <a href={safeHref(url, true)} target="_blank" rel="noreferrer" role="listitem" class="group/slide relative shrink-0 snap-start rounded-[12px]">
                            <img
                              src={safeHref(url, true) ?? url}
                              alt={`Slide ${i() + 1}`}
                              loading="lazy"
                              class="aspect-[4/5] w-40 rounded-[12px] border border-border bg-sunken object-cover transition-transform duration-(--dur-base) group-hover/slide:-translate-y-0.5 sm:w-48"
                            />
                            <span aria-hidden="true" class="absolute top-2 left-2 rounded-[4px] bg-background/80 px-1.5 py-0.5 font-mono text-[10px] tabular-nums backdrop-blur">
                              {String(i() + 1).padStart(2, "0")}/{String((carousel()!.media.carousel ?? []).length).padStart(2, "0")}
                            </span>
                          </a>
                        )}
                      </For>
                      <Show when={!(carousel()!.media.carousel ?? []).length}>
                        <div class="grid aspect-[4/5] w-40 place-items-center rounded-[12px] border border-dashed border-rule bg-sunken font-mono text-xs text-muted-foreground">No slides</div>
                      </Show>
                    </div>
                  </div>
                  <Show when={carousel()!.feedback}>
                    <Feedback text={carousel()!.feedback!} />
                  </Show>
                  <CaptionEditor item={carousel()!} onSaved={props.onChanged} />
                </TabsContent>
              </Show>

              <Show when={image()}>
                <TabsContent value="image" class="grid gap-7">
                  <PlatformResults item={image()!} publishingEnabled={props.publishingEnabled} onChanged={props.onChanged} />
                  <DownloadBar item={image()!} kind="image" />
                  <div class="grid gap-6 sm:grid-cols-[minmax(0,14rem)_1fr]">
                    <div class="relative mx-auto w-full max-w-56">
                      <Show when={image()!.media.image_reel} fallback={<div class="grid aspect-[9/16] place-items-center rounded-[18px] border border-dashed border-rule bg-sunken font-mono text-xs text-muted-foreground">No video</div>}>
                        <video
                          src={safeHref(image()!.media.image_reel, true)}
                          poster={safeHref(image()!.media.image_cover, true)}
                          controls
                          playsinline
                          preload="metadata"
                          class="aspect-[9/16] w-full rounded-[18px] border border-rule bg-sunken object-cover"
                        />
                      </Show>
                    </div>
                    <div class="grid content-start gap-5">
                      <Ledger rows={[
                        ["Made from", "Cheat-sheet slide + music"],
                        ["Version", `v${image()!.version}`],
                        ["Created", `${formatIST(image()!.created_at)} IST`],
                        ["Slot", `${formatIST(image()!.publish_at)} IST`],
                      ]} />
                      <Show when={image()!.feedback}>
                        <Feedback text={image()!.feedback!} />
                      </Show>
                    </div>
                  </div>
                  <CaptionEditor item={image()!} onSaved={props.onChanged} />
                </TabsContent>
              </Show>
            </Tabs>
          </div>
        </SheetContent>
      </Sheet>

      {/* confirm: publish now / reject */}
      <AlertDialog open={confirm() !== null} onOpenChange={(o) => { if (!o) setConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm() === "publish" ? "Publish now?" : "Reject this post?"}</AlertDialogTitle>
            <AlertDialogDescription>
              <Show
                when={confirm() === "publish"}
                fallback={<p>{rejectable().map((i) => `The ${KIND_LABEL[i.kind].toLowerCase()}`).join(" and ")} won't be published. This also updates Telegram.</p>}
              >
                <div class="grid w-full gap-3">
                  <p>This posts publicly right away:</p>
                  <ul class="grid gap-1.5 rounded-lg border border-border p-3">
                    <For each={plan()}>
                      {({ item, targets }) => (
                        <li class="flex items-baseline gap-2 text-foreground">
                          <span class="font-mono text-xs">{KIND_LABEL[item.kind]}</span>
                          <span aria-hidden="true" class="leader" />
                          <span>→ {targets.map((t) => PLATFORM_LABEL[t]).join(" + ")}</span>
                        </li>
                      )}
                    </For>
                  </ul>
                </div>
              </Show>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={confirm() === "reject" ? "destructive" : "default"}
              onClick={() => (confirm() === "publish" ? publishAll() : rejectAll())}
            >
              {confirm() === "publish" ? "Publish now" : "Reject"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* schedule */}
      <Dialog open={scheduleOpen()} onOpenChange={setScheduleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule</DialogTitle>
            <DialogDescription>Approves the post and publishes it at this time (Indian Standard Time), at the next check after it.</DialogDescription>
          </DialogHeader>
          <div class="grid gap-2">
            <Label for="schedule-at" class={MONO}>Date and time (IST)</Label>
            <Input id="schedule-at" type="datetime-local" value={scheduleAt()} onInput={(e) => setScheduleAt(e.currentTarget.value)} class="font-mono" />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setScheduleOpen(false)}>Cancel</Button>
            <Button onClick={scheduleAll} disabled={!scheduleAt() || busy() !== null}>
              <Show when={busy() === "schedule"}>
                <LoaderCircle class="animate-spin" />
              </Show>
              Schedule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* regenerate */}
      <Dialog open={regenOpen()} onOpenChange={(o) => { setRegenOpen(o); if (!o) setFeedback(""); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>What to regenerate?</DialogTitle>
            <DialogDescription>Gemini rewrites it; new previews arrive in about 10 minutes. Add feedback below to steer the rewrite.</DialogDescription>
          </DialogHeader>
          <div class="grid gap-2">
            <Label for="regen-feedback" class={MONO}>Feedback (optional)</Label>
            <Textarea
              id="regen-feedback"
              value={feedback()}
              onInput={(e) => setFeedback(e.currentTarget.value)}
              placeholder='e.g. "Show the example prompt in a highlighted box" or "use the voice Andrew"'
              rows={2}
            />
          </div>
          <div class="grid gap-2">
            <For each={[
              { scope: "content" as const, label: `Reel + ${KIND_LABEL[second()]}`, sub: "one shared script" },
              { scope: "reel" as const, label: "Reel only", sub: null },
              { scope: second(), label: `${KIND_LABEL[second()]} only`, sub: null },
            ]}>
              {(o) => (
                <Button
                  variant="outline"
                  class="h-auto justify-start gap-3 py-2.5 text-left"
                  disabled={busy() !== null}
                  onClick={() => doRegen(o.scope)}
                >
                  <RefreshCw class="size-4 shrink-0" />
                  <span>
                    <span class="font-medium">{o.label}</span>
                    <Show when={o.sub}>
                      <span class="ml-1.5 text-xs text-muted-foreground">({o.sub})</span>
                    </Show>
                  </span>
                </Button>
              )}
            </For>
          </div>
        </DialogContent>
      </Dialog>
    </Show>
  );
}
