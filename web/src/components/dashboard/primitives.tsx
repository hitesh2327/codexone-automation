import { createContext, useContext, createEffect, createSignal, onCleanup, For, type JSX } from "solid-js";
import { Info, TriangleAlert } from "lucide-solid";

import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Tone } from "@/lib/stage";
import { cn } from "@/lib/utils";

/** Page-wide facts every widget needs: demo (actions off), a ticking clock, and whether the intro count-up plays. */
export const DashCtx = createContext<{ demo: boolean; now: number; intro: boolean }>({ demo: false, now: Date.now(), intro: false });
export const useDash = () => useContext(DashCtx);

/** Small label: plain, friendly, sentence case ("dark and softer", see docs/design/references). */
export const MONO = "text-xs font-medium text-muted-foreground";
export const DEMO_TIP = "Sample data. Actions are off.";

export const TEXT: Record<Tone, string> = {
  wait: "text-wait", go: "text-primary", ok: "text-ok", bad: "text-bad", idle: "text-muted-foreground",
};
export const BG: Record<Tone, string> = {
  wait: "bg-wait", go: "bg-primary", ok: "bg-ok-solid", bad: "bg-bad", idle: "bg-muted-foreground/40",
};

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Counts up once, only when mounted during the first load; later refreshes just show the new value. */
export function CountUp(props: { value: number; format?: (n: number) => string }) {
  const dash = useDash();
  const format = (n: number) => (props.format ? props.format(n) : String(Math.round(n)));
  const [shown, setShown] = createSignal(dash.intro && !reducedMotion() ? 0 : props.value);

  createEffect(() => {
    if (!dash.intro || reducedMotion()) {
      setShown(props.value);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - start) / 900));
      setShown(props.value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    onCleanup(() => cancelAnimationFrame(raf));
  });

  return (
    <span class="tabular-nums">
      <span class="sr-only">{format(props.value)}</span>
      <span aria-hidden>{format(shown())}</span>
    </span>
  );
}

/** "02 · Delivery" label with a hairline; every section carries one, and the SAMPLE mark in the demo. */
export function SectionHead(props: { n: string; title: string; hint?: string; id: string }) {
  const dash = useDash();
  return (
    <header class="mb-5 flex items-center gap-3">
      <span aria-hidden class="grid size-9 shrink-0 place-items-center rounded-full bg-raised font-heading text-sm font-semibold text-muted-foreground ring-1 ring-border">{Number(props.n)}</span>
      <div class="min-w-0">
        <h2 id={props.id} class="font-heading text-xl font-semibold tracking-tight">{props.title}</h2>
        {props.hint && <p class="text-xs text-muted-foreground">{props.hint}</p>}
      </div>
      <span aria-hidden class="h-px flex-1 bg-border" />
      {dash.demo && <span class={cn(MONO, "mb-0.5 rounded border border-[var(--brand-accent)]/50 px-1.5 py-px text-[10px] text-[var(--brand-accent)]")}>Sample</span>}
    </header>
  );
}

/** Corner tag on the demo's top cards (section heads carry their own), part of any screenshot. */
export function SampleMark(props: { class?: string; className?: string }) {
  const dash = useDash();
  if (!dash.demo) return null;
  return <span class={cn(MONO, "pointer-events-none absolute top-2.5 right-3 z-[1] rounded border border-[var(--brand-accent)]/50 bg-card/80 px-1.5 py-px text-[10px] text-[var(--brand-accent)]", props.class || props.className)}>Sample</span>;
}

export function Unavailable(props: { what: string; class?: string; className?: string }) {
  return (
    <div role="status" class={cn("flex items-center gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground", props.class || props.className)}>
      <TriangleAlert class="size-4 shrink-0 text-wait" aria-hidden />
      <span><span class="text-foreground/90">{props.what}</span>: unavailable right now. The rest of the page is unaffected.</span>
    </div>
  );
}

export function Empty(props: { title: string; children?: JSX.Element; class?: string; className?: string }) {
  return (
    <div class={cn("grid place-items-center gap-1 rounded-lg border border-dashed px-4 py-8 text-center", props.class || props.className)}>
      <p class="text-sm font-medium">{props.title}</p>
      {props.children && <p class="max-w-sm text-xs text-muted-foreground">{props.children}</p>}
    </div>
  );
}

/** A small (i) that explains how a number is made. Keyboard focusable. */
export function Why(props: { label: string; children: JSX.Element }) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={`How ${props.label} is calculated`}
        class="relative rounded-full text-muted-foreground after:absolute after:-inset-1.5 after:content-[''] hover:text-foreground touch:after:-inset-[15px]"
      >
        <Info class="size-3.5" aria-hidden />
      </TooltipTrigger>
      <TooltipContent side="bottom" class="max-w-64 flex-col items-start text-left leading-snug">
        {props.children}
      </TooltipContent>
    </Tooltip>
  );
}

export function Segmented<T extends string | number>(props: {
  label: string;
  value: T;
  options: { value: T; label: JSX.Element }[];
  onChange: (v: T) => void;
  class?: string;
  className?: string;
}) {
  function onKey(e: KeyboardEvent) {
    const i = props.options.findIndex((o) => o.value === props.value);
    const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? i + 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? i - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const o = props.options[(next + props.options.length) % props.options.length];
    props.onChange(o.value);
    ((e.currentTarget as HTMLElement).querySelectorAll("[role=radio]")[(next + props.options.length) % props.options.length] as HTMLElement | undefined)?.focus();
  }

  return (
    <div role="radiogroup" aria-label={props.label} onKeyDown={onKey} class={cn("inline-flex rounded-lg border bg-muted/40 p-0.5", props.class || props.className)}>
      <For each={props.options}>
        {(o) => {
          const on = () => o.value === props.value;
          return (
            <button
              type="button"
              role="radio"
              aria-checked={on()}
              tabIndex={on() ? 0 : -1}
              onClick={() => props.onChange(o.value)}
              class={cn(
                "min-h-9 rounded-md px-2.5 text-sm font-medium transition-colors touch:min-h-11 sm:px-3",
                on() ? "bg-background text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {o.label}
            </button>
          );
        }}
      </For>
    </div>
  );
}

export function DashSkeleton(props: { days?: number }) {
  return (
    <div class="grid gap-6" role="status" aria-busy="true" aria-label="Loading the dashboard">
      {/* one line of words, so a slow cold start reads as "working", not "broken" */}
      <p class="font-mono text-xs text-muted-foreground">Loading the last {props.days ?? 30} days…</p>
      <Skeleton class="h-[22rem] w-full rounded-2xl" />
      <Skeleton class="h-28 w-full rounded-xl" />
      <div class="grid gap-4 lg:grid-cols-2"><Skeleton class="h-56" /><Skeleton class="h-56" /></div>
    </div>
  );
}
