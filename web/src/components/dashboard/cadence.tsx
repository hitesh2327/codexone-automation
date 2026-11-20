import { createMemo, createSignal, For, Show } from "solid-js";
import { Flame } from "lucide-solid";

import { MONTHS, cadenceSummary, cellSummary, dayText, heatGrid, stateWord, type CadenceDay, type Overview } from "@/lib/dashboard-format";
import { cn } from "@/lib/utils";
import { CountUp, Empty, MONO, Unavailable } from "./primitives";

const CELL: Record<CadenceDay["state"], string> = {
  full: "bg-go/35 border-go/45",
  partial: "border-primary/60 bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--brand-primary)_55%,transparent)_0_2px,transparent_2px_5px)]",
  missed: "border-dashed border-wait bg-wait/10",
  today: "border-2 border-go bg-go/10 motion-safe:animate-pulse",
  none: "border-transparent bg-muted-foreground/15",
};
const LABEL_ROWS = ["Mon", "", "Wed", "", "Fri", "", ""];

export function Cadence(props: { data: Overview }) {
  const c = () => props.data.cadence;
  const grid = createMemo(() => (c().ok ? heatGrid(c().days) : []));
  const [active, setActive] = createSignal<string | null>(null);
  const refs: Record<string, HTMLButtonElement | null> = {};

  const flat = () => grid().flat();
  const lastReal = () => (c().ok ? c().days[c().days.length - 1]?.date : null);
  const focusDate = () => active() ?? lastReal();

  const shown = () => flat().find((d) => d?.date === (active() ?? lastReal())) ?? null;

  function onKey(e: KeyboardEvent, idx: number) {
    const move = { ArrowRight: 7, ArrowLeft: -7, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (move === undefined) return;
    e.preventDefault();
    let i = idx + move;
    const step = Math.sign(move);
    const fl = flat();
    while (i >= 0 && i < fl.length && !fl[i]) i += step;
    const target = fl[i];
    if (target) {
      setActive(target.date);
      refs[target.date]?.focus();
    }
  }

  const big = () => c().days.length <= 31;
  const cell = () => (big() ? "2.75rem" : "1.625rem");
  const legend = ["full", "partial", "missed", "today", "none"] as const;
  const weeks = () =>
    grid()
      .map((col) => col.filter((d): d is CadenceDay => !!d && d.state !== "none"))
      .filter((col) => col.length)
      .map((col) => ({
        from: col[0].date,
        pub: col.reduce((a, d) => a + d.n, 0),
        exp: col.reduce((a, d) => a + d.expected, 0),
      }));

  return (
    <Show
      when={c().ok}
      fallback={<Unavailable what="The cadence heatmap" />}
    >
      <Show
        when={c().days.some((d) => d.state !== "none")}
        fallback={
          <Empty title="Your first day will show up here">
            Once the first post is generated, each day gets a cell: filled when everything went out.
          </Empty>
        }
      >
        <div class={cn("grid gap-6 lg:gap-10", big() ? "lg:grid-cols-[minmax(0,15rem)_auto_minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]")}>
          <div class="grid content-start gap-4">
            <div>
              <p class={MONO}>Days fully published</p>
              <p class="mt-1.5 font-heading text-5xl leading-none font-semibold tracking-tight">
                <CountUp value={c().full_days} /><span class="text-2xl text-muted-foreground"> / {c().counted_days}</span>
              </p>
            </div>
            <p class="flex w-fit items-center gap-1.5 text-sm">
              <Flame class={cn("size-4", c().streak ? "text-[var(--brand-accent)]" : "text-muted-foreground")} aria-hidden />
              {c().streak ? <><strong class="tabular-nums">{c().streak}</strong> day{c().streak === 1 ? "" : "s"} in a row</> : "No current streak"}
            </p>
            <p class="min-h-10 border-l-2 border-primary/60 pl-3 text-sm leading-snug text-foreground/90" aria-live="polite">
              {shown() ? cellSummary(shown()!) : "Hover or focus a day for its numbers."}
            </p>
            <ul class="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-muted-foreground" aria-hidden>
              <For each={legend}>
                {(s) => (
                  <li class="flex items-center gap-1.5">
                    <span class={cn("size-3 shrink-0 rounded-[3px] border", CELL[s], s === "today" && "animate-none")} />
                    {s === "full" ? "All published" : s === "partial" ? "Partly" : s === "missed" ? "Missed" : s === "today" ? "Today" : "Before first post"}
                  </li>
                )}
              </For>
            </ul>
          </div>

          <div class="relative min-w-0 overflow-x-auto pb-1">
            <div class="inline-flex gap-1" style={{ ["--cell" as string]: cell() }} role="group" aria-label={`Daily publishing, last ${c().days.length} days. ${cadenceSummary(c())}. Arrow keys move between days.`}>
              <div aria-hidden class="grid grid-rows-[1rem_repeat(7,var(--cell))] gap-1 pr-1">
                <span />
                <For each={LABEL_ROWS}>
                  {(l, i) => (
                    <span class="flex items-center font-mono text-[10px] text-muted-foreground">
                      {big() ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i()] : l}
                    </span>
                  )}
                </For>
              </div>
              <For each={grid()}>
                {(col, ci) => {
                  const firstDay = col.find(Boolean)!;
                  const prev = grid()[ci() - 1]?.find(Boolean);
                  const month = new Date(`${firstDay.date}T12:00:00Z`).getUTCMonth();
                  const showMonth = !prev || new Date(`${prev.date}T12:00:00Z`).getUTCMonth() !== month;
                  return (
                    <div class="grid grid-rows-[1rem_repeat(7,var(--cell))] gap-1">
                      <span aria-hidden class="overflow-visible font-mono text-[10px] whitespace-nowrap text-muted-foreground">{showMonth ? MONTHS[month] : ""}</span>
                      <For each={col}>
                        {(d, ri) =>
                          d ? (
                            <button
                              type="button"
                              ref={(el) => { refs[d.date] = el; }}
                              tabIndex={d.date === focusDate() ? 0 : -1}
                              aria-label={cellSummary(d)}
                              onFocus={() => setActive(d.date)}
                              onMouseEnter={() => setActive(d.date)}
                              onClick={() => setActive(d.date)}
                              onKeyDown={(e) => onKey(e, ci() * 7 + ri())}
                              class={cn(
                                "relative size-[var(--cell)] rounded-[28%] border transition-transform focus-visible:z-10 motion-safe:hover:scale-110",
                                CELL[d.state],
                                d.date === shown()?.date && "ring-2 ring-foreground/80 ring-offset-2 ring-offset-background"
                              )}
                            >
                              {big() && <span aria-hidden data-glyph={Number(d.date.slice(8))} class={cn("absolute top-1 left-1.5 font-mono text-[10px] leading-none before:content-[attr(data-glyph)]", d.state === "full" || d.state === "partial" || d.state === "today" ? "text-foreground" : "text-muted-foreground", d.state === "partial" && "-mx-0.5 rounded-[2px] bg-background/85 px-0.5")} />}
                              {d.state === "missed" && <span aria-hidden data-glyph="×" class="absolute inset-0 grid place-items-center font-mono text-xs leading-none text-wait before:content-[attr(data-glyph)]" />}
                              {big() && (d.state === "partial" || d.state === "today") && <span aria-hidden data-glyph={d.n} class="absolute right-1 bottom-1 rounded-[2px] bg-background/85 px-0.5 font-mono text-[10px] leading-none text-foreground before:content-[attr(data-glyph)]" />}
                            </button>
                          ) : (
                            <span aria-hidden class="size-[var(--cell)]" />
                          )
                        }
                      </For>
                    </div>
                  );
                }}
              </For>
            </div>
          </div>

          <Show when={big()}>
            <div class="grid content-start gap-2" aria-hidden>
              <p class={MONO}>Week by week</p>
              <ul class="divide-y divide-dashed font-mono text-xs">
                <For each={weeks()}>
                  {(w) => (
                    <li class="grid grid-cols-[4.5rem_minmax(0,1fr)_3.5rem] items-center gap-3 py-2">
                      <span class="text-muted-foreground">{dayText(w.from, false)}</span>
                      <span class="h-1.5 overflow-hidden rounded-full bg-muted">
                        <span class={cn("block h-full rounded-full", w.pub >= w.exp ? "bg-go/70" : "bg-go/40")} style={{ width: `${w.exp ? Math.min(100, (100 * w.pub) / w.exp) : 0}%` }} />
                      </span>
                      <span class="text-right tabular-nums">{w.pub}<span class="text-muted-foreground">/{w.exp}</span></span>
                    </li>
                  )}
                </For>
              </ul>
              <p class="text-[11px] leading-snug text-muted-foreground">Posts live of posts expected ({c().expected_per_day} a day), Monday to Sunday, IST.</p>
            </div>
          </Show>

          <div class="sr-only">
            <table>
              <caption>{cadenceSummary(c())}</caption>
              <thead><tr><th>Day (IST)</th><th>Published</th><th>Expected</th><th>Topics</th><th>Result</th></tr></thead>
              <tbody>
                <For each={c().days}>
                  {(d) => <tr><td>{dayText(d.date)}</td><td>{d.n}</td><td>{d.expected}</td><td>{d.topics}</td><td>{stateWord(d.state)}</td></tr>}
                </For>
              </tbody>
            </table>
          </div>
        </div>
      </Show>
    </Show>
  );
}
