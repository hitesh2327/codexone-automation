import { For, Show } from "solid-js";

import { LEAK_TEXT, deltaText, funnelShape, mixNote, sharePct, type Overview } from "@/lib/dashboard-format";
import { cn } from "@/lib/utils";
import { CountUp, Empty, MONO, Unavailable } from "./primitives";

const STEP = ["fill-go", "fill-go/70", "fill-go/55"];
const STAGE_TEXT = ["Everything the AI drafted", "Got a decision", "You approved", "Went live"];

/** Generated -> decided -> approved -> published, drawn as bars joined by flowing bands. Labels are real text. */
export function Funnel(props: { data: Overview }) {
  const f = () => props.data.funnel;
  const g = () => funnelShape(f().stages.map((s) => s.n), 400, 130);
  const regen = () => f().buckets.regenerated ?? 0;
  const leaks = () => f().leaks.filter((l) => l.n > 0);

  return (
    <Show when={f().ok} fallback={<Unavailable what="The funnel" />}>
      <Show when={f().total > 0} fallback={<Empty title="No posts in this period yet">Drafts appear here after the daily generation runs.</Empty>}>
        <div class="rounded-3xl bg-card ring-1 ring-border p-5 sm:p-6">
          <div role="img" aria-label={`Funnel over ${props.data.window_days} days: ${f().stages.map((s) => `${s.label} ${s.n}`).join(", ")}.`}>
            <svg viewBox={`0 0 ${g().w} ${g().h}`} preserveAspectRatio="none" class="h-36 w-full" aria-hidden>
              <For each={g().bands}>
                {(d) => <path d={d} class="fill-primary/15" />}
              </For>
              <For each={g().bars}>
                {(b, i) => (
                  <rect
                    x={b.x}
                    y={b.y}
                    width={b.w}
                    height={b.h}
                    rx="2"
                    class={i() === g().bars.length - 1 ? "fill-ok-solid" : STEP[i()] ?? "fill-go/55"}
                  />
                )}
              </For>
            </svg>
            <div class="mt-2 grid grid-cols-4">
              <For each={f().stages}>
                {(s, i) => (
                  <div class="min-w-0 pr-1">
                    <p class="font-heading text-2xl leading-none font-semibold tabular-nums sm:text-3xl"><CountUp value={s.n} /></p>
                    <p class="mt-1 text-xs font-medium">{s.label}</p>
                    <p class={cn(MONO, "mt-0.5 text-[10px]")}>{i() ? `${sharePct(s.n, f().total)}%` : "100%"}</p>
                    <p class="mt-1 hidden text-[11px] leading-snug text-muted-foreground sm:block">{STAGE_TEXT[i()]}</p>
                  </div>
                )}
              </For>
            </div>
          </div>

          <div class="mt-5 border-t pt-4">
            <p class={cn(MONO, "mb-2")}>Where the rest went</p>
            <ul class="flex flex-wrap gap-2">
              <Show
                when={leaks().length > 0}
                fallback={<li class="text-xs text-muted-foreground">Nothing dropped out.</li>}
              >
                <For each={leaks()}>
                  {(l) => (
                    <li class="rounded-[4px] border px-2 py-1 text-xs">
                      <strong class="tabular-nums">{l.n}</strong> <span class="text-muted-foreground">{LEAK_TEXT[l.key] ?? l.key}</span>
                    </li>
                  )}
                </For>
              </Show>
            </ul>
            {regen() > 0 && <p class="mt-3 text-xs leading-snug text-muted-foreground">{regen()} sent back to regenerate: that is you steering quality, not a failure. The AI proposes; you decide.</p>}
          </div>
          <div class="sr-only">
            <table>
              <caption>Funnel, last {props.data.window_days} days</caption>
              <tbody>
                <For each={f().stages}>
                  {(s) => <tr><th scope="row">{s.label}</th><td>{s.n}</td></tr>}
                </For>
                <For each={f().leaks}>
                  {(l) => <tr><th scope="row">{LEAK_TEXT[l.key] ?? l.key}</th><td>{l.n}</td></tr>}
                </For>
              </tbody>
            </table>
          </div>
        </div>
      </Show>
    </Show>
  );
}

/** Share of topics per category against the target weight (the amber tick). Deviation is only coloured when n is big enough. */
export function Mix(props: { data: Overview }) {
  const m = () => props.data.mix;
  const max = () => Math.max(40, ...m().categories.flatMap((c) => [c.share, c.target ?? 0]));

  return (
    <Show when={m().ok} fallback={<Unavailable what="Content mix" />}>
      <Show when={m().n > 0} fallback={<Empty title="No topics in this period yet">The mix is counted per topic, once there are some.</Empty>}>
        <div class="rounded-3xl bg-card ring-1 ring-border p-5 sm:p-6">
          <ul class="grid gap-3.5" aria-label="Topic share by category against target">
            <For each={m().categories}>
              {(c) => (
                <li>
                  <div class="flex items-baseline justify-between gap-3">
                    <span class="font-mono text-xs tracking-wide">{c.category}</span>
                    <span class="text-right text-xs text-muted-foreground">
                      <span class="font-mono text-foreground">{c.share.toFixed(0)}%</span> · {c.count} topic{c.count === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div class="relative mt-1.5 h-2.5 rounded-full bg-muted">
                    <div
                      class={cn("h-full rounded-full", c.tone === "off" ? "bg-wait" : c.tone === "on" ? "bg-primary" : "bg-muted-foreground/60")}
                      style={{ width: `${(c.share / max()) * 100}%` }}
                    />
                    {c.target !== null && (
                      <span
                        aria-hidden
                        class="absolute -top-1 h-4.5 w-0.5 rounded bg-foreground"
                        style={{ left: `calc(${(c.target / max()) * 100}% - 1px)` }}
                      />
                    )}
                  </div>
                  <p class={cn("mt-1 text-[11px]", c.tone === "off" ? "text-wait" : "text-muted-foreground")}>
                    {deltaText(c, m().judged)}{c.tone === "off" ? ", outside the normal range" : ""}
                  </p>
                </li>
              )}
            </For>
          </ul>
          <p class="mt-4 flex items-start gap-2 border-t pt-3 text-xs leading-snug text-muted-foreground">
            <span aria-hidden class="mt-0.5 inline-block h-3.5 w-0.5 shrink-0 rounded bg-foreground" />
            <span>Line = your target. {mixNote(m())}</span>
          </p>
        </div>
      </Show>
    </Show>
  );
}
