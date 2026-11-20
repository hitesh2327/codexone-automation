import { createEffect, createMemo, createSignal, For, onMount, Show } from "solid-js";
import { A, useLocation } from "@solidjs/router";
import { BookOpen, Check, CircleDashed, Eye, EyeOff, LoaderCircle, Radar, RefreshCw, Send, ShieldCheck, Compass, Trash2, TriangleAlert, X } from "lucide-solid";
import { toast } from "solid-sonner";

import { AppShell } from "@/components/app-shell";
import { CheckList, GuideSheet, ResultNote, StateDot, StateTag } from "@/components/config/parts";
import { TasteCadenceConfig } from "@/components/config/taste-cadence";
import { UserIntegrations } from "@/components/config/user-integrations";
import { ConnectBotDialog } from "@/components/config/connect-bot-dialog";
import { PageHeader } from "@/components/page-header";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  deleteWebhook, detectChat, getOverview, getUiPreferences, save, saveUiPreferences, setTelegramBotName, verify, type DetectedChat, type FieldState, type Integration,
  type Overview, type Readiness, type State, type UiPreferences, type VerifyResult,
} from "@/lib/config";
import { ago, checkField, cleanValue } from "@/lib/config-format";
import { cn } from "@/lib/utils";

function safeFix(fix: string | null | undefined): string | undefined {
  if (!fix) return undefined;
  return fix.startsWith("/") ? fix : undefined;
}

const MONO = "label-mono";
const errText = (e: unknown, fallback = "Something went wrong. Please try again.") => (e instanceof ApiError ? e.message : fallback);
const STEP_NO: Record<string, string> = { database: "00", gemini: "01", telegram: "02", cloudinary: "03", github: "04" };

// ---------------------------------------------------------------------------------------------
// Readiness
// ---------------------------------------------------------------------------------------------
function ReadinessBanner(props: { r: Readiness; steps: Integration[] }) {
  const done = () => props.steps.filter((s) => s.state === "valid" || s.state === "warning").length;

  return (
    <section aria-labelledby="ready-h" class="grid gap-6 border-b border-rule pb-8">
      <div class="grid items-end gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <p class="label-mono">Readiness</p>
          <h2 id="ready-h" class="mt-1 font-heading text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
            Ready to generate:{" "}
            <span class={props.r.ready_to_generate ? "text-ok" : "text-wait"}>{props.r.ready_to_generate ? "yes" : "not yet"}</span>
          </h2>
          <p class="mt-2 max-w-prose text-sm text-muted-foreground">
            {props.r.ready_to_generate
              ? "Every required service is set and verified with the values in use now. A first generation won't fail because of configuration."
              : props.r.missing.length === 1 ? "One thing is missing. Fix it below and you can start." : `${props.r.missing.length} things are missing. Work through them below, in order.`}
          </p>
        </div>
        <div class="min-w-[12rem]">
          <div class="flex items-baseline justify-between text-xs">
            <span class={MONO}>Setup {done()}/{props.steps.length}</span>
            <span class="numeral text-muted-foreground">v{props.r.config_version}</span>
          </div>
          <div class="mt-2 flex gap-1" role="progressbar" aria-valuemin={0} aria-valuemax={props.steps.length} aria-valuenow={done()} aria-label="Setup steps verified">
            <For each={props.steps}>
              {(s) => (
                <span class={cn("h-1.5 flex-1 rounded-full", s.state === "valid" || s.state === "warning" ? "bg-ok-solid" : s.state === "invalid" ? "bg-bad" : "bg-border")} />
              )}
            </For>
          </div>
        </div>
      </div>

      <Show when={props.r.missing.length > 0}>
        <ol class="grid border-t border-rule">
          <For each={props.r.missing}>
            {(m) => (
              <li class="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 border-b border-rule py-3 sm:grid-cols-[2.5rem_minmax(0,14rem)_minmax(0,1fr)_auto] sm:items-baseline">
                <span class="numeral text-xs text-signal">{m.id}</span>
                <span class="font-medium">{m.label}</span>
                <span class="col-start-2 text-sm text-muted-foreground sm:col-start-3">{m.detail}</span>
                <Show when={safeFix(m.fix)}>
                  <A href={safeFix(m.fix)!} class="col-start-2 text-sm text-primary underline-offset-4 hover:underline sm:col-start-4">Fix<span class="sr-only"> {m.label}</span> →</A>
                </Show>
              </li>
            )}
          </For>
        </ol>
      </Show>

      <details class="group text-sm">
        <summary class="cursor-pointer text-muted-foreground hover:text-foreground">All conditions, and what “ready” doesn't cover</summary>
        <div class="mt-4 grid gap-8 md:grid-cols-2">
          <ul class="grid gap-2">
            <For each={props.r.conditions}>
              {(c) => (
                <li class="flex items-start gap-2">
                  <Show when={c.ok === true}><Check class="mt-0.5 size-4 shrink-0 text-ok" aria-hidden="true" /></Show>
                  <Show when={c.ok === false}><X class="mt-0.5 size-4 shrink-0 text-bad" aria-hidden="true" /></Show>
                  <Show when={c.ok !== true && c.ok !== false}><CircleDashed class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" /></Show>
                  <span>
                    <span class="sr-only">{c.ok === true ? "Met" : c.ok === false ? "Not met" : "Not available"}: </span>
                    <span class="numeral mr-2 text-xs text-muted-foreground">{c.id}</span>{c.label}
                    <Show when={!c.blocking}><span class="ml-2 text-xs text-muted-foreground">(not required yet)</span></Show>
                    <Show when={c.ok !== true}><span class="block text-xs text-muted-foreground">{c.detail}</span></Show>
                  </span>
                </li>
              )}
            </For>
          </ul>
          <div>
            <p class="label-mono mb-2">Can still happen, not a setup problem</p>
            <ul class="grid gap-1 text-muted-foreground">
              <For each={props.r.not_covered}>
                {(x) => <li>· {x}</li>}
              </For>
            </ul>
          </div>
        </div>
      </details>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// SourceNote & FieldRow
// ---------------------------------------------------------------------------------------------
function SourceNote(props: { f: FieldState }) {
  if (!props.f.is_set) return <span>Not set</span>;
  const who = () => props.f.updated_by ? ` by ${props.f.updated_by}` : "";
  return (
    <span class="grid gap-1">
      {props.f.source === "env"
        ? <span>From the server environment{props.f.in_store ? "; it wins over the value saved here" : ""}.</span>
        : <span>Saved here {props.f.updated_at ? ago(props.f.updated_at) : ""}{who()}.</span>}
      <Show when={props.f.conflict}>
        <span class="flex items-start gap-1.5 text-wait">
          <TriangleAlert class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          The environment and this page hold different values. The environment's is used; remove one so they can't drift.
        </span>
      </Show>
      <Show when={props.f.undecryptable}>
        <span class="text-bad">Saved, but this server's master key can't read it. Enter it again.</span>
      </Show>
    </span>
  );
}

function FieldRow(props: {
  f: FieldState;
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  notes?: string[];
  onNotes: (n: string[] | undefined) => void;
  disabled: boolean;
}) {
  const [show, setShow] = createSignal(false);
  const replacing = () => props.value !== undefined;
  const editing = () => !props.f.secret || !props.f.is_set || replacing();
  const current = () => props.value ?? (props.f.secret ? "" : props.f.value ?? "");
  const hint = () => editing() ? checkField(props.f.name, cleanValue(current(), props.f.name).value) : null;
  const id = `field-${props.f.name}`;
  const hintId = `${id}-hint`;

  function onPaste(e: ClipboardEvent) {
    const raw = e.clipboardData?.getData("text") || "";
    const { value: v, notes: n } = cleanValue(raw, props.f.name);
    if (n.length) {
      e.preventDefault();
      props.onChange(v);
      props.onNotes(n);
    }
  }

  return (
    <div class="grid gap-x-6 gap-y-2 border-b border-rule py-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <label for={id} class="pt-2">
        <span class={MONO}>{props.f.label}</span>
        <Show when={!props.f.required}>
          <span class="ml-1.5 text-[11px] text-muted-foreground">optional</span>
        </Show>
      </label>
      <div class="grid min-w-0 gap-1.5">
        <Show
          when={editing()}
          fallback={
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span class="inline-flex items-center gap-1.5 font-mono text-sm">
                <ShieldCheck class="size-4 text-ok" aria-hidden="true" />
                Saved
                <Show when={props.f.fingerprint}>
                  <span class="text-muted-foreground" title="A keyed fingerprint: shows whether the value changed, reveals nothing about it">· {props.f.fingerprint}</span>
                </Show>
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => props.onChange("")} disabled={props.disabled}>
                Replace
              </Button>
            </div>
          }
        >
          <div class="flex min-w-0 gap-2">
            <div class="relative min-w-0 flex-1">
              <Input
                id={id}
                value={current()}
                disabled={props.disabled}
                type={props.f.secret && !show() ? "password" : "text"}
                onInput={(e) => { props.onChange(e.currentTarget.value); props.onNotes(undefined); }}
                onPaste={onPaste}
                placeholder={props.f.shape}
                autocomplete="off"
                spellcheck={false}
                autocapitalize="none"
                aria-describedby={hintId}
                aria-invalid={hint()?.level === "error" || undefined}
                class={cn("h-10 font-mono text-sm", props.f.secret && "pr-10")}
              />
              <Show when={props.f.secret}>
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show() ? `Hide ${props.f.label}` : `Show ${props.f.label}`}
                  class="focus-ring absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                >
                  <Show when={show()} fallback={<Eye class="size-4" />}>
                    <EyeOff class="size-4" />
                  </Show>
                </button>
              </Show>
            </div>
            <Show when={props.f.secret && props.f.is_set && replacing()}>
              <Button type="button" variant="ghost" size="sm" class="h-10" onClick={() => { props.onChange(undefined); props.onNotes(undefined); }}>
                Cancel
              </Button>
            </Show>
          </div>
        </Show>
        <div id={hintId} class="grid gap-1 text-xs text-muted-foreground" aria-live="polite">
          <Show when={props.notes && props.notes.length > 0}>
            <span class="text-go">Cleaned your paste: {props.notes!.join(", ")}.</span>
          </Show>
          <Show when={hint() && hint()!.level !== "ok"}>
            <span class={hint()!.level === "error" ? "text-bad" : "text-wait"}>{hint()!.text}</span>
          </Show>
          <Show when={hint() && hint()!.level === "ok" && current()}>
            <span class="text-ok">{hint()!.text}</span>
          </Show>
          <Show when={!hint() && editing() && props.f.help}>
            <span>{props.f.help}</span>
          </Show>
          <SourceNote f={props.f} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Step
// ---------------------------------------------------------------------------------------------
type Confirm = { title: string; body: any; action: string; run: () => void } | null;

function Step(props: {
  integ: Integration;
  onChanged: (i: Integration, r?: Readiness) => void;
  onGuide: (id: string) => void;
  setConfirm: (c: Confirm) => void;
}) {
  const [edits, setEdits] = createSignal<Record<string, string | undefined>>({});
  const [notes, setNotes] = createSignal<Record<string, string[] | undefined>>({});
  const [busy, setBusy] = createSignal<null | "save" | "verify" | "deep" | "detect">(null);
  const [result, setResult] = createSignal<VerifyResult | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [chats, setChats] = createSignal<DetectedChat[] | null>(null);
  const [unknownSave, setUnknownSave] = createSignal(false);
  const [connectTgOpen, setConnectTgOpen] = createSignal(false);
  const [connectingTg, setConnectingTg] = createSignal(false);

  const changed = createMemo(() => {
    const out: Record<string, string> = {};
    const e = edits();
    for (const f of props.integ.fields) {
      const v = e[f.name];
      if (v === undefined) continue;
      const clean = cleanValue(v, f.name).value;
      if (f.secret ? clean !== "" : clean !== (f.value ?? "")) out[f.name] = clean;
    }
    return out;
  });

  const formatError = createMemo(() => Object.entries(changed()).some(([k, v]) => checkField(k, v)?.level === "error"));
  const shown = createMemo(() => result() ?? props.integ.check ?? null);
  const state = createMemo<State>(() => (busy() === "save" || busy() === "verify" || busy() === "deep" ? "checking" : props.integ.state));
  const visible = createMemo(() => props.integ.fields.filter((f) => !f.advanced));
  const advanced = createMemo(() => props.integ.fields.filter((f) => f.advanced));
  const bot = createMemo(() => (typeof shown()?.evidence?.bot === "string" ? (shown()!.evidence.bot as string) : null));

  function applySaved(i: Integration, r?: Readiness) {
    setEdits({});
    setNotes({});
    setChats(null);
    setUnknownSave(false);
    props.onChanged(i, r);
  }

  async function doSave(unverified = false) {
    setBusy("save");
    setError(null);
    setUnknownSave(false);
    const expected = Object.fromEntries(Object.keys(changed()).map((k) => [k, props.integ.fields.find((f) => f.name === k)?.version ?? 0]));
    try {
      const r = await save(props.integ.name, changed(), expected, unverified);
      setResult(r.result);
      applySaved(r.integration, r.readiness);
      toast.success(`${props.integ.title} saved${r.result.status === "warning" ? " (with a warning)" : unverified ? " unverified" : " and verified"}`);
    } catch (x) {
      if (x instanceof ApiError && x.data?.result) setResult(x.data.result as VerifyResult);
      if (x instanceof ApiError && x.code === "verify_unknown") setUnknownSave(true);
      if (x instanceof ApiError && x.code === "conflict") toast.error("Someone changed this while you were editing. Reloaded the latest.");
      setError(x instanceof ApiError && x.code === "verify_failed" ? "Nothing was saved: the check failed. Your previous value still works." : errText(x));
      if (x instanceof ApiError && x.code === "conflict") props.onChanged(props.integ);
    } finally {
      setBusy(null);
    }
  }

  async function doVerify(deep = false) {
    setBusy(deep ? "deep" : "verify");
    setError(null);
    try {
      const r = await verify(props.integ.name, changed(), deep ? "deep" : "live", deep);
      setResult(r.result);
      if (!Object.keys(changed()).length) props.onChanged(props.integ);
    } catch (x) {
      setError(errText(x));
    } finally {
      setBusy(null);
    }
  }

  async function doDetect() {
    setBusy("detect");
    setError(null);
    setChats(null);
    try {
      const token = changed().TG_BOT_TOKEN;
      const r = await detectChat(token);
      if (r.code) setError(`${r.message} ${r.hint ?? ""}`);
      else setChats(r.chats);
    } catch (x) {
      setError(errText(x));
    } finally {
      setBusy(null);
    }
  }

  const webhookBlocked = createMemo(() => shown()?.code === "telegram.webhook_set");
  const canSave = createMemo(() => Object.keys(changed()).length > 0 && !formatError() && !busy() && props.integ.editable);

  async function handleConfirmConnectTg(botName: string) {
    const b = bot();
    if (!b) return;
    setConnectingTg(true);
    try {
      await setTelegramBotName(botName);
      toast.success(`Telegram bot name updated to '${botName}'`);
    } catch {
      // Ignored
    } finally {
      setConnectingTg(false);
      setConnectTgOpen(false);
      window.open(`https://t.me/${b.replace(/^@/, "")}?start=setup`, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <section id={props.integ.name} aria-labelledby={`${props.integ.name}-h`} class="scroll-mt-24 border-t border-rule pt-8 first:border-t-0 first:pt-0">
      <header class="mb-6 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-5">
        <span aria-hidden="true" class="num-badge">{STEP_NO[props.integ.name]}</span>
        <div class="min-w-0 pt-1">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 id={`${props.integ.name}-h`} class="font-heading text-2xl font-semibold tracking-tight">{props.integ.title}</h2>
            <StateTag state={state()} />
            <Show when={props.integ.minutes > 0}>
              <span class="font-mono text-[11px] text-muted-foreground">~{props.integ.minutes} min</span>
            </Show>
          </div>
          <p class="mt-1 max-w-prose text-sm text-muted-foreground">{props.integ.blurb}</p>
        </div>
        <Button variant="ghost" size="sm" class="col-start-2 -ml-2.5 w-fit sm:col-start-3 sm:ml-0" onClick={() => props.onGuide(props.integ.name)}>
          <BookOpen class="mr-1 size-4" />Where do I get this?
        </Button>
      </header>

      <Show when={props.integ.name === "gemini"}>
        <p class="mb-4 max-w-prose border-l-2 border-wait/60 pl-3 text-xs leading-relaxed text-muted-foreground">
          Data use: Google states that on the Gemini Paid Tier your prompts and responses are not used to improve its products.
          Read the <a class="text-primary underline-offset-4 hover:underline" href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noopener noreferrer">Gemini API terms</a> for
          what applies to a Free Tier key before you use it for customers.
        </p>
      </Show>

      <Show when={props.integ.fields.length > 0}>
        <div class="border-t border-rule">
          <For each={visible()}>
            {(f) => (
              <FieldRow
                f={f}
                value={edits()[f.name]}
                disabled={!!busy() || !props.integ.editable}
                onChange={(v) => setEdits((e) => ({ ...e, [f.name]: v }))}
                notes={notes()[f.name]}
                onNotes={(n) => setNotes((x) => ({ ...x, [f.name]: n }))}
              />
            )}
          </For>
          <Show when={advanced().length > 0}>
            <details class="border-b border-rule py-3">
              <summary class="cursor-pointer text-sm text-muted-foreground hover:text-foreground">Advanced: model choice</summary>
              <For each={advanced()}>
                {(f) => (
                  <FieldRow
                    f={f}
                    value={edits()[f.name]}
                    disabled={!!busy()}
                    onChange={(v) => setEdits((e) => ({ ...e, [f.name]: v }))}
                    notes={notes()[f.name]}
                    onNotes={(n) => setNotes((x) => ({ ...x, [f.name]: n }))}
                  />
                )}
              </For>
            </details>
          </Show>
        </div>
      </Show>

      <Show when={props.integ.name === "telegram"}>
        <div class="mt-4 grid gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <Show when={bot()}>
              <Button
                variant="outline"
                size="sm"
                type="button"
                onClick={() => setConnectTgOpen(true)}
              >
                <Send class="size-3.5" />
                Open {bot()!} in Telegram
              </Button>
            </Show>
            <Button
              variant="outline"
              size="sm"
              onClick={doDetect}
              disabled={!!busy() || (!changed().TG_BOT_TOKEN && !props.integ.fields.find((f) => f.name === "TG_BOT_TOKEN")?.is_set)}
            >
              <Show when={busy() === "detect"} fallback={<Radar class="size-4 mr-1" />}>
                <LoaderCircle class="animate-spin size-4 mr-1" />
              </Show>
              Detect my chat
            </Button>
            <span class="text-xs text-muted-foreground">Press Start on your bot first. Detecting never consumes approval button presses.</span>
          </div>
          <Show when={chats()}>
            <fieldset class="grid gap-1 rounded-md border border-rule p-3">
              <legend class="label-mono px-1">Chats that messaged your bot</legend>
              <For each={chats()!}>
                {(c) => (
                  <label class="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-0.5 rounded px-2 py-1.5 hover:bg-raised">
                    <input
                      type="radio"
                      name="tg-chat"
                      class="accent-[var(--brand-primary)]"
                      checked={(edits().TG_CHAT_ID ?? props.integ.fields.find((f) => f.name === "TG_CHAT_ID")?.value ?? "") === c.id}
                      onChange={() => setEdits((e) => ({ ...e, TG_CHAT_ID: c.id }))}
                    />
                    <span class="min-w-0 flex-1 break-words">{c.title ?? "Untitled chat"}</span>
                    <span class="basis-full pl-7 font-mono text-xs text-muted-foreground sm:basis-auto sm:pl-0">{c.type} · {c.id}</span>
                  </label>
                )}
              </For>
            </fieldset>
          </Show>

          <ConnectBotDialog
            open={connectTgOpen()}
            onOpenChange={setConnectTgOpen}
            onConfirm={handleConfirmConnectTg}
            isConnecting={connectingTg()}
          />
        </div>
      </Show>

      <Show when={props.integ.editable || props.integ.name === "database"}>
        <div class="mt-5 flex flex-wrap items-center gap-2">
          <Show when={props.integ.editable}>
            <Button onClick={() => doSave()} disabled={!canSave()}>
              <Show when={busy() === "save"} fallback={<ShieldCheck class="size-4 mr-1" />}>
                <LoaderCircle class="animate-spin size-4 mr-1" />
              </Show>
              Verify & save
            </Button>
          </Show>
          <Button variant="outline" onClick={() => doVerify()} disabled={!!busy() || (!props.integ.required_set && !Object.keys(changed()).length && props.integ.name !== "database")}>
            <Show when={busy() === "verify"} fallback={<RefreshCw class="size-4 mr-1" />}>
              <LoaderCircle class="animate-spin size-4 mr-1" />
            </Show>
            {Object.keys(changed()).length ? "Check without saving" : "Verify again"}
          </Button>
          <Show when={props.integ.name === "gemini"}>
            <Button
              variant="ghost"
              disabled={!!busy() || !props.integ.required_set}
              onClick={() => props.setConfirm({
                title: "Run a real Gemini request?",
                action: "Run it",
                body: "This sends one tiny structured request to Gemini. It uses 1 request of today's quota and confirms the model can produce the JSON the pipeline needs.",
                run: () => doVerify(true),
              })}
            >
              <Show when={busy() === "deep"}><LoaderCircle class="animate-spin size-4 mr-1" /></Show>
              Run a real test
            </Button>
          </Show>
          <Show when={props.integ.name === "telegram"}>
            <Button
              variant="ghost"
              disabled={!!busy() || !props.integ.required_set}
              onClick={() => props.setConfirm({
                title: "Send a test message?",
                action: "Send it",
                body: "Your bot will post one plain message (no buttons) in the approval chat. Nothing is published anywhere.",
                run: () => doVerify(true),
              })}
            >
              <Show when={busy() === "deep"} fallback={<Send class="size-4 mr-1" />}>
                <LoaderCircle class="animate-spin size-4 mr-1" />
              </Show>
              Send test message
            </Button>
          </Show>
          <Show when={unknownSave()}>
            <Button
              variant="outline"
              onClick={() => props.setConfirm({
                title: "Save without verifying?",
                action: "Save unverified",
                body: "The service didn't answer, so we couldn't check this value. It will be saved and marked Unknown until a check succeeds.",
                run: () => doSave(true),
              })}
            >
              Save unverified
            </Button>
          </Show>
          <Show when={shown()}>
            <span class="ml-auto text-xs text-muted-foreground">
              {"ran_at" in (shown() as any) ? `Last verified ${ago(((shown() as any)).ran_at)}` : `Checked ${ago(shown()!.checked_at)}`}
              {shown()!.latency_ms ? ` · ${shown()!.latency_ms} ms` : ""}
            </span>
          </Show>
        </div>
      </Show>

      <div aria-live="polite" class="mt-4 grid gap-4">
        <Show when={error()}>
          <p role="alert" class="text-sm text-bad">{error()}</p>
        </Show>
        <Show when={shown() && (shown()!.code || shown()!.status !== "valid")}>
          <ResultNote code={shown()!.code} message={shown()!.message} hint={shown()!.hint} />
        </Show>
        <Show when={webhookBlocked()}>
          <Button
            variant="destructive"
            size="sm"
            class="w-fit"
            onClick={() => props.setConfirm({
              title: "Remove the webhook from this bot?",
              action: "Remove webhook",
              body: "Telegram sends updates either to a webhook or to polling, never both. Removing it lets this app read approvals. If another app relies on that webhook, it will stop receiving updates.",
              run: async () => {
                try {
                  await deleteWebhook(changed().TG_BOT_TOKEN);
                  toast.success("Webhook removed. Verifying again…");
                  doVerify();
                } catch (x) {
                  toast.error(errText(x));
                }
              },
            })}
          >
            <Trash2 class="size-4 mr-1" />Remove webhook
          </Button>
        </Show>
        <Show when={shown() && shown()!.checks?.length > 0}>
          <CheckList checks={shown()!.checks} />
        </Show>
        <Show when={!shown() && props.integ.last_check && props.integ.state === "stale"}>
          <p class="text-sm text-wait">
            A value changed since the last check ({ago(props.integ.last_check!.ran_at)}). Verify again so readiness counts it.
          </p>
        </Show>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Later
// ---------------------------------------------------------------------------------------------
function Later(props: { items: Integration[] }) {
  return (
    <section id="later" aria-labelledby="later-h" class="scroll-mt-24 border-t border-rule pt-8">
      <header class="mb-4 flex items-start gap-5">
        <span aria-hidden="true" class="num-badge">05</span>
        <div class="pt-1">
          <h2 id="later-h" class="font-heading text-2xl font-semibold tracking-tight">Publishing & extras</h2>
          <p class="mt-1 max-w-prose text-sm text-muted-foreground">Not needed to generate. These keep working from the server environment; their dashboard checks arrive in the next release, so we don't claim they work.</p>
        </div>
      </header>
      <dl class="border-t border-rule">
        <For each={props.items}>
          {(i) => (
            <div class="grid gap-x-6 gap-y-1 border-b border-rule py-3 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:items-baseline">
              <dt class="font-medium">{i.title}</dt>
              <dd class="text-sm text-muted-foreground">
                {i.blurb} {i.fields.some((f) => f.is_set) ? `Set (${i.fields.filter((f) => f.is_set).length}/${i.fields.length} values, from the ${i.fields.some((f) => f.source === "store") ? "Config page" : "environment"}).` : "Not set."}
              </dd>
              <dd><StateTag state={i.fields.some((f) => f.is_set) ? "unverified" : "not_set"} /></dd>
            </div>
          )}
        </For>
      </dl>
    </section>
  );
}

export default function ConfigPage() {
  const auth = useAuth();
  const [data, setData] = createSignal<Overview | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [guide, setGuide] = createSignal<string | null>(null);
  const [confirm, setConfirm] = createSignal<Confirm>(null);
  const [uiPrefs, setUiPrefs] = createSignal<UiPreferences | null>(null);
  const [uiPrefBusy, setUiPrefBusy] = createSignal(false);
  const location = useLocation();

  const isOnboarding = createMemo(() => auth.user()?.config_completed === false || !!(location.state as { onboarding?: boolean })?.onboarding);
  const isAdmin = createMemo(() => auth.user()?.role === "admin" || auth.user()?.role === "owner");
  const isOwner = createMemo(() => auth.user()?.role === "owner");

  function load() {
    if (!isAdmin()) return;
    getOverview().then((d) => { setData(d); setError(null); }).catch((x) => setError(errText(x, "Couldn't load the configuration.")));
    if (isOwner()) getUiPreferences().then(setUiPrefs).catch(() => {});
  }

  async function toggleGithubRun(next: boolean) {
    setUiPrefBusy(true);
    try {
      const saved = await saveUiPreferences({ show_github_run: next });
      setUiPrefs(saved);
      toast.success(saved.show_github_run ? "GitHub run links enabled on Generate page" : "GitHub run links hidden on Generate page");
    } catch (x) {
      toast.error(errText(x, "Could not update UI preferences."));
    } finally {
      setUiPrefBusy(false);
    }
  }

  onMount(() => {
    load();
  });

  createEffect(() => {
    const d = data();
    const h = location.hash;
    if (!d || !h) return;
    document.getElementById(h.slice(1))?.scrollIntoView({ block: "start" });
  });

  const tier1 = createMemo(() => data()?.integrations.filter((i) => i.tier === 1) ?? []);
  const later = createMemo(() => data()?.integrations.filter((i) => i.tier > 1) ?? []);
  const steps = createMemo(() => tier1().filter((i) => i.name !== "database"));

  function onChanged(i: Integration, r?: Readiness) {
    if (r) {
      setData((d) => d && { ...d, readiness: r, integrations: d.integrations.map((x) => (x.name === i.name ? i : x)) });
    } else {
      load();
    }
  }

  return (
    <AppShell>
      <div class="mx-auto grid max-w-[72rem] gap-8 px-4 py-6 md:px-8 md:py-9">
        <PageHeader
          index="05"
          eyebrow="Setup & health"
          title="Config"
          lead="Connect the services this app runs on. Every value is checked against the real service before it is saved, so a typo can't break a working setup."
          actions={
            <>
              <A href="/config/guide" class={buttonVariants({ variant: "outline", size: "sm" })}>
                <BookOpen class="mr-1 size-4" />Setup guide
              </A>
              <Button variant="ghost" size="sm" onClick={load} aria-label="Reload"><RefreshCw class="size-4" /></Button>
            </>
          }
        />

        <Show when={isOnboarding()}>
          <div class="flex flex-col gap-3 rounded-xl border border-signal/40 bg-signal/10 p-5 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
            <div class="flex items-start gap-3">
              <div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-signal/20 text-signal">
                <Compass class="size-5" />
              </div>
              <div>
                <h3 class="font-heading font-semibold text-foreground">Welcome to Mintly. A few choices and you're ready</h3>
                <p class="mt-0.5 text-xs text-muted-foreground">
                  Pick your content taste, where to post (Instagram, YouTube) and when, below. Then Mintly starts drafting posts for you to approve.
                </p>
              </div>
            </div>
            <a href="#taste-cadence" class="inline-flex shrink-0 items-center justify-center rounded-md bg-signal px-4 py-2 text-xs font-semibold text-background transition-opacity hover:opacity-90">
              Start setup
            </a>
          </div>
        </Show>

        <TasteCadenceConfig isOnboarding={isOnboarding()} onComplete={load} />

        <UserIntegrations />

        <Show when={isOwner() && uiPrefs()}>
          <section aria-labelledby="owner-prefs-h" class="grid gap-3 rounded-xl border border-rule bg-card/50 p-5">
            <div>
              <p class="label-mono">Owner preferences</p>
              <h2 id="owner-prefs-h" class="mt-1 font-heading text-lg font-semibold tracking-tight">Generate page visibility</h2>
            </div>
            <label class="flex cursor-pointer items-start gap-3 text-sm">
              <Checkbox
                checked={uiPrefs()!.show_github_run}
                disabled={uiPrefBusy()}
                onChange={(v) => toggleGithubRun(v)}
                class="mt-0.5"
              />
              <span class="grid gap-0.5">
                <span class="font-medium">Show “Open GitHub run” link on the Generate page</span>
                <span class="text-xs text-muted-foreground">
                  Only the owner can view or change this setting. When turned off, GitHub run URLs are hidden from the Generate page and API responses.
                </span>
              </span>
            </label>
          </section>
        </Show>

        <Show when={error()}>
          <p role="alert" class="rounded-md border border-bad/40 bg-bad/10 p-4 text-sm text-bad">{error()}</p>
        </Show>
        <Show when={!data() && !error() && isAdmin()}>
          <div class="grid gap-4" role="status" aria-label="Loading configuration">
            <div class="shimmer h-28 rounded-md" />
            <div class="shimmer h-72 rounded-md" />
          </div>
        </Show>

        <Show when={data() && isAdmin()}>
          <ReadinessBanner r={data()!.readiness} steps={steps()} />
          <Show when={data()!.precedence === "env" && tier1().some((i) => i.fields.some((f) => f.source === "env"))}>
            <p class="max-w-prose text-xs text-muted-foreground">
              Some values come from the server environment (marked below). While the app migrates, the environment wins over values
              saved here, and GitHub Actions keeps using its own repository secrets until they are removed.
            </p>
          </Show>
          <div class="grid gap-10 lg:grid-cols-[12rem_minmax(0,1fr)]">
            <nav aria-label="Setup steps" class="h-fit lg:sticky lg:top-8">
              <ol class="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3 lg:grid-cols-1 lg:border-l lg:border-rule">
                <For each={[...tier1(), ...(later().length ? [{ name: "later", title: "Publishing & extras", state: "unverified" as State }] : [])]}>
                  {(s) => (
                    <li>
                      <a href={`#${s.name}`} class="flex items-center gap-2.5 rounded py-1.5 text-sm text-muted-foreground hover:text-foreground lg:-ml-px lg:border-l-2 lg:border-transparent lg:pl-4">
                        <span class="numeral w-5 text-[11px]">{s.name === "later" ? "05" : STEP_NO[s.name]}</span>
                        <StateDot state={s.state} />
                        <span class="truncate">{s.title}</span>
                      </a>
                    </li>
                  )}
                </For>
              </ol>
              <p class="mt-6 hidden text-xs leading-relaxed text-muted-foreground lg:block">
                Secrets are write-only: once saved they're never shown again, only a fingerprint that changes when the value does.
              </p>
            </nav>
            <div class="grid min-w-0 gap-12">
              <For each={tier1()}>
                {(i) => <Step integ={i} onChanged={onChanged} onGuide={setGuide} setConfirm={setConfirm} />}
              </For>
              <Show when={later().length > 0}>
                <Later items={later()} />
              </Show>
            </div>
          </div>
        </Show>
      </div>

      <GuideSheet id={guide()} open={!!guide()} onOpenChange={(o) => { if (!o) setGuide(null); }} />

      <AlertDialog open={!!confirm()} onOpenChange={(o) => { if (!o) setConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm()?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm()?.body}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const c = confirm(); setConfirm(null); c?.run(); }}>
              {confirm()?.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
