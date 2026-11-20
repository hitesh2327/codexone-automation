import { createEffect, createMemo, createSignal, createUniqueId, onCleanup, Show } from "solid-js";
import { Info, Sparkles, TriangleAlert } from "lucide-solid";
import { toast } from "solid-sonner";

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Segmented } from "@/components/dashboard/primitives";
import { ApiError } from "@/lib/api";
import { checkTopic, requestGeneration } from "@/lib/generate";
import { cn } from "@/lib/utils";
import {
  NARRATION_NOTE, POST_FORMAT_LABEL, POST_FORMAT_NOTE, SLOT_LABEL, narrationOptions, newIdempotencyKey, postFormatOptions,
  type GenConfig, type Job, type Narration, type PostFormat, type Slot,
} from "@/lib/generate-format";

export type Prefill = {
  nonce: number; slot?: string; category?: string; topic?: string; source_url?: string; language?: Narration;
  post_format?: PostFormat;
};

const AUTO = "auto";

function Hint(props: { id: string; children: any; tone?: "muted" | "bad" | "warn" }) {
  return (
    <p id={props.id} class={cn("text-xs leading-snug", props.tone === "bad" ? "text-bad" : props.tone === "warn" ? "text-wait" : "text-muted-foreground")}>
      {props.children}
    </p>
  );
}

/** "Generate now": slot, category, optional own topic + link. Always confirms before anything is dispatched. */
export function GenerateForm(props: {
  cfg: GenConfig;
  /** Today's slots (the only ones a run can be requested for). */
  slots: Slot[];
  /** Why the form can't be used right now (no token, a run is active, daily limit), or null. */
  blocked: string | null;
  prefill: Prefill | null;
  onRequested: (job: Job) => void;
  onActive: (job: Job) => void;
  onRefresh: () => void;
}) {
  const uid = createUniqueId();
  const [slot, setSlot] = createSignal(AUTO);
  const [category, setCategory] = createSignal(AUTO);
  const [topic, setTopic] = createSignal("");
  const [url, setUrl] = createSignal("");
  const [force, setForce] = createSignal(false);
  const [allowDup, setAllowDup] = createSignal(false);
  const defaultLanguage = () => (props.cfg.default_language ?? "en") as Narration;
  const [language, setLanguage] = createSignal<Narration>(defaultLanguage());
  const defaultFormat = () => (props.cfg.default_post_format ?? "carousel") as PostFormat;
  const [format, setFormat] = createSignal<PostFormat>(defaultFormat());

  createEffect(() => { setLanguage(defaultLanguage()); });
  createEffect(() => { setFormat(defaultFormat()); });

  const [dup, setDup] = createSignal<{ title: string; date: string } | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [confirm, setConfirm] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  let submitting = false;
  let key = newIdempotencyKey();
  let rootEl: HTMLFormElement | undefined;

  createEffect(() => {
    const pf = props.prefill;
    if (!pf) return;
    setSlot(pf.slot ?? AUTO);
    if (pf.category !== undefined) setCategory(pf.category || AUTO);
    if (pf.topic !== undefined) setTopic(pf.topic);
    if (pf.source_url !== undefined) setUrl(pf.source_url);
    setLanguage(pf.language ?? defaultLanguage());
    setFormat(pf.post_format ?? defaultFormat());
    setForce(false);
    setAllowDup(false);
    setError(null);
    rootEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });

  const t = createMemo(() => topic().trim());
  const minLen = () => props.cfg.topic_length[0];
  const maxLen = () => props.cfg.topic_length[1];
  const info = createMemo(() => props.slots.find((s) => s.time === slot()));
  const needsForce = createMemo(() => {
    const inf = info();
    return !!inf && (inf.state === "generated" || inf.state === "stale");
  });

  // Tell the admin about a repeat while they type, not only after they press the button.
  createEffect(() => {
    const currentTopic = t();
    setDup(null);
    setAllowDup(false);
    if (currentTopic.length < minLen() || currentTopic.length > maxLen()) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      checkTopic(currentTopic, ctrl.signal).then((r) => setDup(r.duplicate)).catch(() => {});
    }, 500);
    onCleanup(() => { clearTimeout(timer); ctrl.abort(); });
  });

  const topicErr = createMemo(() => {
    const curr = t();
    if (!curr) return null;
    if (curr.length < minLen()) return `At least ${minLen()} characters`;
    if (curr.length > maxLen()) return `At most ${maxLen()} characters`;
    return null;
  });

  const categoryErr = createMemo(() => {
    return t() && category() === AUTO && props.cfg.categories.length > 0 ? "Pick a category for your own topic" : null;
  });

  const urlErr = createMemo(() => {
    const u = url().trim();
    return u && !/^https:\/\/\S+$/i.test(u) ? "Use a full https:// link" : null;
  });

  const invalid = createMemo(() => !!(topicErr() || categoryErr() || urlErr() || (url().trim() && !t())));
  const waiting = createMemo(() => (needsForce() && !force()) || (!!dup() && !allowDup()));
  const disabled = createMemo(() => !!props.blocked || invalid() || waiting() || busy());
  const quotaWarn = createMemo(() => !!props.cfg.quota_cooldown_until && new Date(props.cfg.quota_cooldown_until).getTime() > Date.now());

  async function submit() {
    if (submitting || busy()) return;
    submitting = true;
    setBusy(true);
    setError(null);
    try {
      const job = await requestGeneration({
        slot: slot(),
        category: category() === AUTO ? null : category(),
        topic: t() || null,
        source_url: url().trim() || null,
        force: force(),
        allow_duplicate: allowDup(),
        language: language(),
        post_format: format(),
        confirm_quota: !!quotaWarn(),
        idempotency_key: key,
      });
      key = newIdempotencyKey();
      setLanguage(defaultLanguage());
      setFormat(defaultFormat());
      toast.success("Request sent. Previews arrive in Telegram when it finishes.");
      props.onRequested(job);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.status !== 0 && e.status !== 502 && e.status !== 503 && e.status !== 504) key = newIdempotencyKey();
      if (e.code === "job_active" && e.data?.job) props.onActive(e.data.job as Job);
      else if (e.code === "duplicate_topic") setDup({ title: String(e.data?.title ?? ""), date: String(e.data?.date ?? "") });
      else setError(e.message);
      if (["job_active", "cap_reached", "quota_cooldown", "not_configured", "dispatch_failed"].includes(e.code ?? "") || e.status === 504) props.onRefresh();
      if (e.code !== "duplicate_topic") toast.error(e.message);
    } finally {
      setBusy(false);
      submitting = false;
    }
  }

  const slotText = () => slot() === AUTO ? "the next free slot" : `today ${slot()} IST`;

  return (
    <form
      ref={rootEl}
      aria-labelledby={`${uid}-title`}
      onSubmit={(e) => { e.preventDefault(); if (!disabled()) setConfirm(true); }}
      class="grid gap-5 border-t border-rule pt-7 lg:sticky lg:top-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8"
    >
      <div>
        <p class="label-mono mb-1.5">New request</p>
        <h2 id={`${uid}-title`} class="font-heading text-xl font-semibold tracking-tight">Generate now</h2>
        <p class="mt-1 text-sm text-muted-foreground">One reel and {format() === "image_reel" ? "one image reel" : "one carousel"}. Nothing is posted until you approve it.</p>
      </div>

      <Show when={props.blocked}>
        <p role="status" class="flex gap-2 border-l-[3px] border-wait bg-wait/10 py-2.5 pr-3 pl-3.5 text-sm">
          <Info class="mt-0.5 size-4 shrink-0 text-wait" aria-hidden="true" />
          <span>{props.blocked}</span>
        </p>
      </Show>
      <Show when={quotaWarn() && !props.blocked}>
        <p role="status" class="flex gap-2 border-l-[3px] border-wait bg-wait/10 py-2.5 pr-3 pl-3.5 text-sm">
          <TriangleAlert class="mt-0.5 size-4 shrink-0 text-wait" aria-hidden="true" />
          <span>Gemini's free quota ran out recently, so this will probably fail. You can still try; you'll be asked to confirm.</span>
        </p>
      </Show>

      <fieldset disabled={!!props.blocked} class="grid min-w-0 divide-y divide-border border-y border-border disabled:opacity-60 [&>*]:py-4">
        <div class="grid gap-1.5">
          <Label class="label-mono" for={`${uid}-slot`}>Slot</Label>
          <Select
            value={slot()}
            onChange={(v) => { if (v) { setSlot(v); setForce(false); } }}
            options={[AUTO, ...props.slots.map(s => s.time)]}
            itemComponent={(itemProps) => (
              <SelectItem item={itemProps.item}>
                {itemProps.item.rawValue === AUTO
                  ? "Next free slot"
                  : (() => {
                      const s = props.slots.find(x => x.time === itemProps.item.rawValue);
                      return s ? `Today ${s.time} IST · ${SLOT_LABEL[s.state]}` : itemProps.item.rawValue;
                    })()}
              </SelectItem>
            )}
          >
            <SelectTrigger id={`${uid}-slot`} class="w-full data-[size=default]:h-11">
              <SelectValue<string>>
                {(state) => {
                  const val = state.selectedOption();
                  if (!val || val === AUTO) return "Next free slot";
                  const s = props.slots.find(x => x.time === val);
                  return s ? `Today ${s.time} IST · ${SLOT_LABEL[s.state]}` : val;
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent />
          </Select>
          <Show when={info()?.state === "late"}>
            <Hint id={`${uid}-slot-note`} tone="warn">This slot has passed. The post goes out as soon as you approve it.</Hint>
          </Show>
          <Show when={needsForce()}>
            <Hint id={`${uid}-slot-note`} tone="warn">
              {info()!.state === "generated" ? "This slot already has a post." : `This slot passed over ${props.cfg.late_limit_hours}h ago.`} Tick “extra post” below to generate anyway.
            </Hint>
          </Show>
        </div>

        <div class="grid gap-1.5">
          <Label class="label-mono" for={`${uid}-cat`}>Category</Label>
          <Select
            value={category()}
            onChange={(v) => { if (v) setCategory(v); }}
            options={[AUTO, ...props.cfg.categories.map(c => c.name)]}
            itemComponent={(itemProps) => (
              <SelectItem item={itemProps.item}>
                {itemProps.item.rawValue === AUTO ? "Auto (by weight)" : itemProps.item.rawValue}
              </SelectItem>
            )}
          >
            <SelectTrigger id={`${uid}-cat`} class="w-full data-[size=default]:h-11" aria-invalid={!!categoryErr()} aria-describedby={categoryErr() ? `${uid}-cat-err` : undefined}>
              <SelectValue<string>>
                {(state) => state.selectedOption() === AUTO ? "Auto (by weight)" : (state.selectedOption() || "Auto (by weight)")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent />
          </Select>
          <Show when={categoryErr()}>
            <Hint id={`${uid}-cat-err`} tone="bad">{categoryErr()}</Hint>
          </Show>
        </div>

        <div class="grid gap-1.5">
          <Label id={`${uid}-voice`} class="label-mono">Narration</Label>
          <Segmented<Narration> label="Narration" value={language()} onChange={setLanguage} options={narrationOptions(defaultLanguage())} class="w-fit" />
          <Hint id={`${uid}-voice-note`}>{NARRATION_NOTE[language()]}</Hint>
        </div>

        <div class="grid gap-1.5">
          <Label id={`${uid}-format`} class="label-mono">With the reel</Label>
          <Segmented<PostFormat> label="With the reel" value={format()} onChange={setFormat} options={postFormatOptions(defaultFormat())} class="w-fit" />
          <Hint id={`${uid}-format-note`}>{POST_FORMAT_NOTE[format()]}</Hint>
        </div>

        <div class="grid gap-1.5">
          <Label for={`${uid}-topic`} class="label-mono">
            Your own topic <span class="tracking-normal normal-case">(optional)</span>
          </Label>
          <Input
            id={`${uid}-topic`}
            value={topic()}
            onInput={(e) => setTopic(e.currentTarget.value)}
            class="h-11"
            placeholder="e.g. How consistent hashing works"
            autocomplete="off"
            maxLength={maxLen() + 40}
            aria-invalid={!!topicErr()}
            aria-describedby={`${uid}-topic-help${topicErr() ? ` ${uid}-topic-err` : ""}${dup() ? ` ${uid}-dup` : ""}`}
          />
          <Hint id={`${uid}-topic-help`}>
            {t() ? `${t().length}/${maxLen()}. ` : ""}Skips the trending search. It still gets the same accuracy review; checking it before you approve is on you.
          </Hint>
          <Show when={topicErr()}>
            <Hint id={`${uid}-topic-err`} tone="bad">{topicErr()}</Hint>
          </Show>
          <Show when={dup()}>
            <div id={`${uid}-dup`} role="status" class="grid gap-2 border-l-[3px] border-wait bg-wait/10 py-2.5 pr-3 pl-3.5 text-sm">
              <span>
                Looks like “{dup()!.title}”{dup()!.date ? ` (${dup()!.date})` : ""}, which was covered recently.
              </span>
              <span class="flex items-start gap-2">
                <Checkbox id={`${uid}-dup-ok`} checked={allowDup()} onChange={(v) => setAllowDup(v)} class="mt-0.5" />
                <Label for={`${uid}-dup-ok`} class="text-sm leading-snug font-normal">Generate it anyway (new angle)</Label>
              </span>
            </div>
          </Show>
        </div>

        <div class="grid gap-1.5">
          <Label for={`${uid}-url`} class="label-mono">
            Source link <span class="tracking-normal normal-case">(optional)</span>
          </Label>
          <Input
            id={`${uid}-url`}
            type="url"
            inputMode="url"
            value={url()}
            onInput={(e) => setUrl(e.currentTarget.value)}
            class="h-11"
            placeholder="https://"
            autocomplete="off"
            disabled={!t()}
            aria-invalid={!!urlErr()}
            aria-describedby={`${uid}-url-help${urlErr() ? ` ${uid}-url-err` : ""}`}
          />
          <Hint id={`${uid}-url-help`}>The page is not read. The link is only cited with the post, so the topic must stand on its own.</Hint>
          <Show when={urlErr()}>
            <Hint id={`${uid}-url-err`} tone="bad">{urlErr()}</Hint>
          </Show>
        </div>

        <div class="flex items-start gap-2.5">
          <Checkbox id={`${uid}-force`} checked={force()} onChange={(v) => setForce(v)} class="mt-0.5" />
          <div class="grid gap-0.5">
            <Label for={`${uid}-force`} class="leading-snug">Extra post for a slot that already has one</Label>
            <p class="text-xs text-muted-foreground">Also needed for a slot that passed over {props.cfg.late_limit_hours}h ago.</p>
          </div>
        </div>
      </fieldset>

      <Show when={error()}>
        <p role="alert" class="border-l-[3px] border-bad bg-bad/10 py-2.5 pr-3 pl-3.5 text-sm text-bad">{error()}</p>
      </Show>

      <div class="grid gap-1.5">
        <Button type="submit" size="lg" class="h-11 w-full" disabled={disabled()} aria-describedby={`${uid}-quota`}>
          <Sparkles />
          {busy() ? "Sending…" : "Generate"}
        </Button>
        <p id={`${uid}-quota`} class="text-center text-xs text-muted-foreground">
          {props.cfg.used_today} of {props.cfg.daily_cap} dashboard runs used today
        </p>
      </div>

      <AlertDialog open={confirm()} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Generate a post for {slotText()}?</AlertDialogTitle>
            <AlertDialogDescription>
              <div class="grid gap-2 text-left">
                <ul class="grid gap-1 rounded-lg border bg-muted/40 p-3 text-sm text-foreground">
                  <li><span class="text-muted-foreground">Category:</span> {category() === AUTO ? "Auto (by weight)" : category()}</li>
                  <li><span class="text-muted-foreground">Topic:</span> {t() || "Picked from today's trending topics"}</li>
                  <li><span class="text-muted-foreground">Narration:</span> {language() === "hi" ? "Hinglish (Hindi voice, no subtitles)" : "English"}</li>
                  <li><span class="text-muted-foreground">With the reel:</span> {format() === "image_reel" ? "Image reel (cheat sheet + music)" : POST_FORMAT_LABEL.carousel}</li>
                  <Show when={url().trim()}>
                    <li class="break-all"><span class="text-muted-foreground">Link:</span> {url().trim()} (cited, not read)</li>
                  </Show>
                  <Show when={force()}>
                    <li>Adds an extra post to a slot that has one or has long passed.</li>
                  </Show>
                </ul>
                <p>It takes about 5 to 10 minutes and uses Gemini quota and GitHub Actions minutes. Previews are sent to Telegram; <strong>nothing is published until you approve it</strong>.</p>
                <Show when={quotaWarn()}>
                  <p class="text-wait">Gemini's free quota ran out recently. This will probably fail.</p>
                </Show>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={submit} disabled={busy()}>{quotaWarn() ? "Generate anyway" : "Generate"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
