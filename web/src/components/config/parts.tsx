import { For, Show } from "solid-js";
import { A } from "@solidjs/router";
import { ArrowUpRight, Check, CircleDashed, LoaderCircle, Minus, TriangleAlert, X } from "lucide-solid";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { CheckRow, State } from "@/lib/config";
import { STATE_LABEL, STATE_ROLE, errorAnchor } from "@/lib/config-format";
import { GUIDES, TROUBLESHOOTING, VERIFIED_ON, type Guide } from "@/lib/config-guides";
import { cn } from "@/lib/utils";

const ROLE_TAG = {
  ok: "text-ok border-ok/35 bg-ok/10",
  wait: "text-wait border-wait/40 bg-wait/10",
  bad: "text-bad border-bad/40 bg-bad/10",
  go: "text-go border-go/35 bg-go/10",
  idle: "text-muted-foreground border-border",
} as const;

/** Card/step status: icon + words (never colour alone). */
export function StateTag(props: { state: State; className?: string }) {
  const role = () => STATE_ROLE[props.state] ?? "idle";

  return (
    <span class={cn("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-[4px] border px-2 text-xs font-medium", ROLE_TAG[role()], props.className)}>
      <Show when={props.state === "checking"}>
        <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
      </Show>
      <Show when={props.state === "valid"}>
        <Check class="size-3.5" aria-hidden="true" />
      </Show>
      <Show when={props.state === "invalid"}>
        <X class="size-3.5" aria-hidden="true" />
      </Show>
      <Show when={props.state === "not_set" || props.state === "unverified"}>
        <CircleDashed class="size-3.5" aria-hidden="true" />
      </Show>
      <Show when={props.state !== "checking" && props.state !== "valid" && props.state !== "invalid" && props.state !== "not_set" && props.state !== "unverified"}>
        <TriangleAlert class="size-3.5" aria-hidden="true" />
      </Show>
      {STATE_LABEL[props.state] ?? props.state}
    </span>
  );
}

/** A dot for compact places (step rail). The label sits next to it, and the state is in sr-only text. */
export function StateDot(props: { state: State }) {
  const role = () => STATE_ROLE[props.state] ?? "idle";
  const bg = () => ({ ok: "bg-ok", wait: "bg-wait", bad: "bg-bad", go: "bg-go animate-pulse", idle: "border border-muted-foreground/60" }[role()]);
  return (
    <span class={cn("inline-block size-2 shrink-0 rounded-full", bg())}>
      <span class="sr-only">{STATE_LABEL[props.state]}</span>
    </span>
  );
}

/** The individual checks of one verification, as a ledger. */
export function CheckList(props: { checks: CheckRow[] }) {
  return (
    <ul class="grid gap-px overflow-hidden rounded-md border border-rule bg-rule text-sm">
      <For each={props.checks}>
        {(c) => {
          const state = () => c.ok === true ? (c.soft ? "warn" : "ok") : c.ok === false ? "fail" : "skip";
          const word = () => ({ ok: "Passed", warn: "Passed with a warning", fail: "Failed", skip: "Not run" }[state()]);
          const tone = () => ({ ok: "text-ok", warn: "text-wait", fail: "text-bad", skip: "text-muted-foreground" }[state()]);

          return (
            <li class="grid grid-cols-[1.25rem_1fr] gap-x-2 bg-background px-3 py-2 sm:grid-cols-[1.25rem_minmax(0,1fr)_auto]">
              <Show when={state() === "ok"}><Check class={cn("mt-0.5 size-4", tone())} aria-hidden="true" /></Show>
              <Show when={state() === "warn"}><TriangleAlert class={cn("mt-0.5 size-4", tone())} aria-hidden="true" /></Show>
              <Show when={state() === "fail"}><X class={cn("mt-0.5 size-4", tone())} aria-hidden="true" /></Show>
              <Show when={state() === "skip"}><Minus class={cn("mt-0.5 size-4", tone())} aria-hidden="true" /></Show>
              <span class="min-w-0">
                <span class="sr-only">{word()}: </span>
                {c.label}
                <Show when={c.evidence}>
                  <span class="block text-xs break-words text-muted-foreground">{c.evidence}</span>
                </Show>
              </span>
              <span class="col-start-2 text-xs text-muted-foreground sm:col-start-3 sm:self-start sm:pt-1">
                {c.depth === "format" ? "format" : c.depth === "deep" ? "real test" : "live"}
              </span>
            </li>
          );
        }}
      </For>
    </ul>
  );
}

function External(props: { href: string; children: any }) {
  return (
    <a href={props.href} target="_blank" rel="noopener noreferrer" class="inline-flex items-baseline gap-0.5 break-all text-primary underline-offset-4 hover:underline">
      {props.children}<ArrowUpRight class="size-3 shrink-0 self-center" aria-hidden="true" /><span class="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function Unverified(props: { why: string }) {
  return (
    <details class="mt-1.5 text-xs text-muted-foreground">
      <summary class="inline-flex cursor-pointer items-center gap-1 rounded-[3px] border border-wait/40 px-1.5 py-px text-xs text-wait">Unverified</summary>
      <p class="mt-1 max-w-prose">{props.why}</p>
    </details>
  );
}

/** One integration's guide: time, before you start, a numbered step rail, success, mistakes, security, sources. */
export function GuideBody(props: { guide: Guide; compact?: boolean }) {
  return (
    <div class="grid gap-7">
      <p class="max-w-prose text-[15px] leading-relaxed">{props.guide.purpose}</p>
      <dl class="grid gap-2 text-sm">
        <div class="flex items-baseline gap-3"><dt class="label-mono">Time</dt><span aria-hidden="true" class="leader" /><dd>{props.guide.minutes ? `about ${props.guide.minutes} min` : "done at install"}</dd></div>
        <div class="flex items-baseline gap-3"><dt class="label-mono">Checked</dt><span aria-hidden="true" class="leader" /><dd>against the official docs on {VERIFIED_ON}</dd></div>
      </dl>
      <Show when={props.guide.before.length > 0}>
        <section>
          <h3 class="label-mono mb-2">Before you start</h3>
          <ul class="grid gap-1 text-sm">
            <For each={props.guide.before}>
              {(b) => <li class="flex gap-2"><span aria-hidden="true" class="text-signal">·</span>{b}</li>}
            </For>
          </ul>
        </section>
      </Show>
      <section>
        <h3 class="label-mono mb-3">Steps</h3>
        <ol class="relative grid gap-5 pl-9 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-px before:bg-rule">
          <For each={props.guide.steps}>
            {(s, i) => (
              <li class="relative text-sm leading-relaxed">
                <span aria-hidden="true" class="absolute top-0 -left-9 grid size-6 place-items-center rounded-full border border-rule bg-background font-mono text-[11px]">{i() + 1}</span>
                <span class="sr-only">Step {i() + 1}: </span>{s.text}
                <Show when={s.link}>
                  <div class="mt-1"><External href={s.link!.href}>{s.link!.label}</External></div>
                </Show>
                <Show when={s.unverified}>
                  <Unverified why={s.unverified!} />
                </Show>
              </li>
            )}
          </For>
        </ol>
      </section>
      <section class="border-l-2 border-ok/60 pl-4">
        <h3 class="label-mono mb-1">When it works</h3>
        <p class="text-sm">{props.guide.success}</p>
      </section>
      <section>
        <h3 class="label-mono mb-2">Common mistakes</h3>
        <ul class="grid gap-2 text-sm">
          <For each={props.guide.mistakes}>
            {(m) => <li class="flex gap-2"><TriangleAlert aria-hidden="true" class="mt-0.5 size-3.5 shrink-0 text-wait" />{m}</li>}
          </For>
        </ul>
      </section>
      <section>
        <h3 class="label-mono mb-1">Security</h3>
        <p class="text-sm text-muted-foreground">{props.guide.security}</p>
      </section>
      <Show when={!props.compact}>
        <section>
          <h3 class="label-mono mb-2">Sources</h3>
          <ul class="grid gap-1 text-sm">
            <For each={props.guide.sources}>
              {(s) => <li><External href={s.href}>{s.label}</External></li>}
            </For>
          </ul>
        </section>
      </Show>
    </div>
  );
}

/** "Where do I get this?": the guide in a side sheet, so the form stays where it is. */
export function GuideSheet(props: { id: string | null; open: boolean; onOpenChange: (v: boolean) => void }) {
  const guide = () => GUIDES.find((g) => g.id === props.id);

  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent class="w-full overflow-y-auto sm:max-w-lg data-[side=right]:sm:max-w-lg">
        <Show when={guide()}>
          <SheetHeader class="border-b border-rule px-6 pt-6 pb-4">
            <p class="label-mono">Setup guide</p>
            <SheetTitle class="text-2xl">{guide()!.title}</SheetTitle>
            <SheetDescription>Follow these steps in another tab, then come back and paste.</SheetDescription>
          </SheetHeader>
          <div class="px-6 pb-8">
            <GuideBody guide={guide()!} compact />
            <p class="mt-8 text-sm">
              <A href={`/config/guide/${guide()!.id}`} class="text-primary underline-offset-4 hover:underline">
                Open the full guide with sources
              </A>
            </p>
          </div>
        </Show>
      </SheetContent>
    </Sheet>
  );
}

/** Message + next step for a failed/warning result, linking to its troubleshooting entry. */
export function ResultNote(props: { code: string | null; message: string; hint: string }) {
  if (!props.code) return null;
  const t = () => TROUBLESHOOTING[props.code!];

  return (
    <div class="grid gap-1 text-sm">
      <p class="font-medium">{props.message || t()?.title}</p>
      <Show when={props.hint}>
        <p class="text-muted-foreground">{props.hint}</p>
      </Show>
      <Show when={t()}>
        <p>
          <A href={`/config/guide/errors#${errorAnchor(props.code!)}`} class="text-primary underline-offset-4 hover:underline">
            How to fix: {t()!.title}
          </A>
        </p>
      </Show>
    </div>
  );
}
