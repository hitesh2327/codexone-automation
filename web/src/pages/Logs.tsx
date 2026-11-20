import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { A, useSearchParams } from "@solidjs/router";
import { ChevronRight, CircleDot, ExternalLink, FilterX, RefreshCw, Search } from "lucide-solid";

import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import {
  ago, dayLabel, groupByDay, listLogs, logsSummary, mergeNewest, timeIST,
  type Level, type LogEntry, type LogsResponse, type Summary,
} from "@/lib/logs";
import { cn } from "@/lib/utils";

const ANY = "__any";
const PAGE = 100;
const LIVE_MS = 5000;
const FILTER_KEYS = ["level", "source", "event", "post_id", "q", "date_from", "date_to"] as const;
const SOURCES = ["dashboard", "telegram", "pipeline", "publisher", "auth"];

const LEVELS: { id: Level; label: string; tag: string; text: string; bar: string; chip: string }[] = [
  { id: "info", label: "Info", tag: "INFO", text: "text-go", bar: "bg-go/60", chip: "border-go/45 bg-go/10 text-go" },
  { id: "warning", label: "Warnings", tag: "WARN", text: "text-wait", bar: "bg-wait", chip: "border-wait/45 bg-wait/10 text-wait" },
  { id: "error", label: "Errors", tag: "ERR", text: "text-bad", bar: "bg-bad", chip: "border-bad/45 bg-bad/10 text-bad" },
];

function Seg(props: { on?: boolean; disabled?: boolean; onClick: () => void; label: string; children: any }) {
  return (
    <button
      type="button"
      aria-pressed={props.disabled ? undefined : !!props.on}
      disabled={props.disabled}
      onClick={props.onClick}
      aria-label={props.label}
      class={cn(
        "inline-flex min-h-8 items-center gap-1.5 rounded-[4px] border px-2 whitespace-nowrap transition-colors duration-(--dur-fast) touch:min-h-11 disabled:cursor-default",
        props.on ? "border-rule bg-raised text-foreground" : "border-transparent enabled:hover:bg-raised enabled:hover:text-foreground",
      )}
    >
      {props.children}
    </button>
  );
}

const LEVEL = Object.fromEntries(LEVELS.map((l) => [l.id, l])) as Record<Level, (typeof LEVELS)[number]>;

function Row(props: { e: LogEntry; open: boolean; fresh: boolean; onToggle: () => void }) {
  const lv = () => LEVEL[props.e.level] ?? LEVEL.info;
  const panelId = `log-${props.e.id}`;

  return (
    <li class={cn("relative border-b border-border/60 last:border-b-0", props.fresh && "animate-pulse bg-go/5")}>
      <span aria-hidden="true" class={cn("absolute inset-y-0 left-0 w-0.5", lv().bar)} />
      <button
        type="button"
        onClick={props.onToggle}
        aria-expanded={props.open}
        aria-controls={panelId}
        class="grid w-full grid-cols-[auto_1fr] items-start gap-x-3 gap-y-0.5 py-2.5 pr-3 pl-4 text-left transition-colors duration-(--dur-fast) hover:bg-raised focus-visible:bg-raised focus-visible:outline-offset-[-2px] sm:grid-cols-[4.5rem_3rem_minmax(0,13rem)_1fr]"
      >
        <span class="font-mono text-xs tabular-nums text-muted-foreground sm:pt-px">{timeIST(props.e.created_at)}</span>
        <span class={cn("font-mono text-[10px] font-semibold tracking-wider sm:pt-[3px]", lv().text)}>{lv().tag}</span>
        <span class="col-start-2 row-start-2 truncate font-mono text-xs text-muted-foreground sm:col-start-3 sm:row-start-1 sm:pt-px">{props.e.event}</span>
        <span class="col-start-2 row-start-3 min-w-0 text-sm break-words sm:col-start-4 sm:row-start-1">
          <ChevronRight aria-hidden="true" class={cn("mr-1 -ml-0.5 inline size-3.5 text-muted-foreground transition-transform", props.open && "rotate-90")} />
          {props.e.message}
        </span>
      </button>
      <Show when={props.open}>
        <div id={panelId} class="mb-2 ml-4 grid gap-2 border-l border-dashed border-border pr-3 pl-3 text-xs sm:ml-[4.75rem]">
          <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-muted-foreground">
            <dt>entry</dt><dd class="break-all">#{props.e.id} · {props.e.created_at}</dd>
            <dt>source</dt><dd>{props.e.source}</dd>
            <Show when={props.e.actor}>
              <dt>actor</dt><dd class="break-all">{props.e.actor}</dd>
            </Show>
            <Show when={props.e.post_id}>
              <dt>post</dt>
              <dd class="break-all">
                <A href={`/posts?post=${encodeURIComponent(props.e.post_id!)}`} class="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">
                  {props.e.post_id}<ExternalLink class="size-3" aria-hidden="true" />
                </A>
              </dd>
            </Show>
          </dl>
          <Show when={props.e.detail} fallback={<p class="font-mono text-muted-foreground">no extra detail</p>}>
            <pre class="max-h-72 overflow-auto rounded-md border bg-sunken p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words">
              {JSON.stringify(props.e.detail, null, 2)}
            </pre>
          </Show>
        </div>
      </Show>
    </li>
  );
}

export default function Logs() {
  const [params, setParams] = useSearchParams();
  const filters = () => ({
    level: (params.level as string) || "",
    source: (params.source as string) || "",
    event: (params.event as string) || "",
    post_id: (params.post_id as string) || "",
    q: (params.q as string) || "",
    date_from: (params.date_from as string) || "",
    date_to: (params.date_to as string) || "",
  });

  const [entries, setEntries] = createSignal<LogEntry[]>([]);
  const [facets, setFacets] = createSignal<LogsResponse["facets"]>({ level: {}, source: {} });
  const [next, setNext] = createSignal<number | null>(null);
  const [summary, setSummary] = createSignal<Summary | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [loadingMore, setLoadingMore] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [live, setLive] = createSignal(false);
  const [openIds, setOpenIds] = createSignal<Set<number>>(new Set());
  const [fresh, setFresh] = createSignal<Set<number>>(new Set());
  const [search, setSearch] = createSignal((params.q as string) || "");
  const [now, setNow] = createSignal(Date.now());
  const [updatedAt, setUpdatedAt] = createSignal<number | null>(null);

  let abortCtrl: AbortController | null = null;

  function loadSummary() {
    logsSummary().then(setSummary).catch(() => {});
  }

  async function load(reset: boolean) {
    abortCtrl?.abort();
    const ctrl = new AbortController();
    abortCtrl = ctrl;
    try {
      const res = await listLogs(filters(), { limit: PAGE }, ctrl.signal);
      if (reset) {
        setEntries(res.items);
        setNext(res.next_before_id);
        setOpenIds(new Set<number>());
      } else {
        const cur = entries();
        const merged = mergeNewest(cur, res.items);
        if (merged !== cur) {
          setFresh(new Set<number>(merged.slice(0, merged.length - cur.length).map((e) => e.id)));
          setEntries(merged);
        }
      }
      setFacets(res.facets);
      setUpdatedAt(Date.now());
      setError(null);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(e instanceof ApiError ? e.message : "Couldn't load the log.");
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }

  onMount(() => {
    load(true);
    loadSummary();

    const t = setInterval(() => setNow(Date.now()), 30000);

    onCleanup(() => {
      clearInterval(t);
      abortCtrl?.abort();
    });
  });

  createEffect(() => {
    if (!live()) return;
    const interval = setInterval(() => {
      if (!document.hidden) {
        load(false);
        loadSummary();
      }
    }, LIVE_MS);
    onCleanup(() => clearInterval(interval));
  });

  createEffect(() => {
    if (!fresh().size) return;
    const t = setTimeout(() => setFresh(new Set<number>()), 1800);
    onCleanup(() => clearTimeout(t));
  });

  function setFilter(key: (typeof FILTER_KEYS)[number], value: string) {
    setParams({ [key]: value && value !== ANY ? value : undefined }, { replace: true });
  }

  createEffect(() => {
    const q = search();
    const t = setTimeout(() => {
      if (q.trim() !== ((params.q as string) || "")) {
        setFilter("q", q.trim());
      }
    }, 300);
    onCleanup(() => clearTimeout(t));
  });

  createEffect(() => {
    filters();
    setLoading(true);
    load(true);
  });

  async function loadMore() {
    const n = next();
    if (!n) return;
    setLoadingMore(true);
    try {
      const res = await listLogs(filters(), { before_id: n, limit: PAGE });
      setEntries((cur) => [...cur, ...res.items.filter((i) => !cur.some((c) => c.id === i.id))]);
      setNext(res.next_before_id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't load older entries.");
    } finally {
      setLoadingMore(false);
    }
  }

  const levels = () => (filters().level ?? "").split(",").filter(Boolean);
  const toggleLevel = (id: string) => {
    const cur = levels();
    setFilter("level", (cur.includes(id) ? cur.filter((l) => l !== id) : [...cur, id]).join(","));
  };
  const errorsOnly = () => levels().length === 1 && levels()[0] === "error";
  const warnOnly = () => levels().length === 1 && levels()[0] === "warning";
  const hasFilters = createMemo(() => FILTER_KEYS.some((k) => !!params[k]));
  const groups = createMemo(() => groupByDay(entries()));
  const sources = createMemo(() => Array.from(new Set([...SOURCES, ...Object.keys(facets().source), ...(filters().source ? [filters().source] : [])])));
  const errors24 = createMemo(() => summary()?.last_24h.error ?? 0);
  const warn24 = createMemo(() => summary()?.last_24h.warning ?? 0);

  const pubOn = createMemo(() => filters().event === "post.published");
  const lastPub = createMemo(() => summary()?.last_publish);
  const lastErr = createMemo(() => summary()?.last_error);

  return (
    <AppShell>
      <div class="mx-auto grid max-w-[78rem] gap-6 px-4 py-6 md:px-8 md:py-9">
        <PageHeader
          index="06"
          eyebrow="Record"
          title="Logs"
          lead="Everything that happened to your posts: decisions, publishing, sign-ins."
          meta={
            <Show when={updatedAt()}>
              <span class="font-mono text-[11px] text-muted-foreground tabular-nums" title="Last checked">
                {live() && <span class="text-go">tailing · </span>}{timeIST(new Date(updatedAt()!).toISOString())} IST
              </span>
            </Show>
          }
          actions={
            <>
              <Button
                variant={live() ? "default" : "outline"}
                size="sm"
                aria-pressed={live()}
                onClick={() => setLive((v) => !v)}
                title={`Check for new entries every ${LIVE_MS / 1000}s while this tab is open`}
              >
                <CircleDot class={live() ? "animate-pulse" : ""} />
                Live tail
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setLoading(true);
                  load(true);
                  loadSummary();
                }}
              >
                <RefreshCw class={loading() ? "animate-spin" : ""} />
                Refresh
              </Button>
            </>
          }
        />

        {/* 24h status bar */}
        <div
          role="group"
          aria-label="Last 24 hours"
          class="grid grid-cols-2 items-center gap-x-1 gap-y-0.5 rounded-lg border bg-sunken px-2 py-1.5 font-mono text-xs text-muted-foreground sm:flex sm:flex-wrap"
        >
          <span aria-hidden="true" class="col-span-2 px-2 pt-1 text-xs text-foreground sm:px-1.5 sm:pt-0">24h</span>
          <span aria-hidden="true" class="mr-1 hidden h-4 w-px bg-rule sm:block" />
          <Seg
            on={errorsOnly()}
            onClick={() => setFilter("level", errorsOnly() ? "" : "error")}
            label={`Errors in the last 24 hours: ${summary() ? errors24() : "loading"}. Show errors only`}
          >
            <span class={cn("font-semibold", errors24() ? "text-bad" : "")}>ERR</span>
            <span class={cn("tabular-nums", errors24() ? "text-foreground" : "")}>{summary() ? errors24() : "–"}</span>
          </Seg>
          <span aria-hidden="true" class="max-sm:hidden">·</span>
          <Seg
            on={warnOnly()}
            onClick={() => setFilter("level", warnOnly() ? "" : "warning")}
            label={`Warnings in the last 24 hours: ${summary() ? warn24() : "loading"}. Show warnings only`}
          >
            <span class={cn("font-semibold", warn24() ? "text-wait" : "")}>WARN</span>
            <span class={cn("tabular-nums", warn24() ? "text-foreground" : "")}>{summary() ? warn24() : "–"}</span>
          </Seg>
          <span aria-hidden="true" class="max-sm:hidden">·</span>
          <Seg
            on={pubOn()}
            onClick={() => setFilter("event", pubOn() ? "" : "post.published")}
            label={`Last publish: ${summary() ? (lastPub() ? `${ago(lastPub()!.created_at, now())}, ${lastPub()!.message}` : "never") : "loading"}. Show publishes only`}
          >
            <span>last publish</span>
            <span class={lastPub() ? "text-ok" : ""}>{summary() ? (lastPub() ? ago(lastPub()!.created_at, now()) : "never") : "–"}</span>
            <Show when={lastPub()}>
              <span class="hidden max-w-[18rem] truncate sm:inline">({lastPub()!.message.replace(/^Published /, "")})</span>
            </Show>
          </Seg>
          <span aria-hidden="true" class="max-sm:hidden">·</span>
          <Seg
            disabled={!lastErr()}
            onClick={() => setFilter("level", "error")}
            label={`Last error: ${summary() ? (lastErr() ? `${ago(lastErr()!.created_at, now())}, ${lastErr()!.event}: ${lastErr()!.message}` : "none") : "loading"}${lastErr() ? ". Show errors" : ""}`}
          >
            <span>last error</span>
            <span class={lastErr() ? "text-bad" : ""}>{summary() ? (lastErr() ? ago(lastErr()!.created_at, now()) : "none") : "–"}</span>
            <Show when={lastErr()}>
              <span class="hidden sm:inline" title={lastErr()!.message}>({lastErr()!.event})</span>
            </Show>
          </Seg>
        </div>

        {/* filters */}
        <div class="grid gap-2">
          <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Level">
            <span aria-hidden="true" class="label-mono mr-1">Level</span>
            <For each={LEVELS}>
              {(l) => {
                const on = () => levels().includes(l.id);
                return (
                  <button
                    type="button"
                    aria-pressed={on()}
                    onClick={() => toggleLevel(l.id)}
                    class={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-[4px] border px-2.5 font-mono text-xs transition-colors duration-(--dur-fast) touch:h-11",
                      on() ? l.chip : "text-muted-foreground hover:bg-raised hover:text-foreground",
                    )}
                  >
                    <span aria-hidden="true" class={cn("size-1.5 rounded-[1px]", l.bar)} />
                    {l.label}
                    <span class="tabular-nums">{facets().level[l.id] ?? 0}</span>
                  </button>
                );
              }}
            </For>
          </div>

          <div class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <div class="relative col-span-2 sm:w-64">
              <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                value={search()}
                onInput={(e) => setSearch(e.currentTarget.value)}
                placeholder="Search messages"
                class="pl-9"
                aria-label="Search messages"
              />
            </div>
            <Select<string>
              value={filters().source || ANY}
              onChange={(v) => setFilter("source", v === ANY ? "" : (String(v) ?? ""))}
              options={[ANY, ...sources()]}
              itemComponent={(itemProps) => {
                const val = itemProps.item.rawValue as string;
                return (
                  <SelectItem item={itemProps.item}>
                    {val === ANY ? "Any source" : `${val}${facets().source[val] ? ` (${facets().source[val]})` : ""}`}
                  </SelectItem>
                );
              }}
            >
              <SelectTrigger class="col-span-2 w-full sm:w-44" aria-label="Source">
                <SelectValue<string>>
                  {(state) => {
                    const v = state.selectedOption();
                    if (!v || v === ANY) return "Any source";
                    return v;
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent />
            </Select>

            <Input
              type="date"
              value={filters().date_from ?? ""}
              onChange={(e) => setFilter("date_from", e.currentTarget.value)}
              aria-label="From date"
              class="w-full sm:w-38"
            />
            <Input
              type="date"
              value={filters().date_to ?? ""}
              onChange={(e) => setFilter("date_to", e.currentTarget.value)}
              aria-label="To date"
              class="w-full sm:w-38"
            />

            <Show when={filters().event || filters().post_id}>
              <span class="col-span-2 inline-flex items-center gap-1 rounded-[4px] border border-rule px-2 py-1 font-mono text-xs break-all text-muted-foreground">
                <Show when={filters().event}>event: {filters().event}*</Show>
                <Show when={filters().post_id}>post: {filters().post_id}</Show>
              </span>
            </Show>

            <Show when={hasFilters()}>
              <Button
                variant="ghost"
                size="sm"
                class="col-span-2 sm:col-span-1"
                onClick={() => { setSearch(""); setParams({}, { replace: true }); }}
              >
                <FilterX />
                Clear
              </Button>
            </Show>
          </div>
        </div>

        <Show when={error()}>
          <p role="alert" class="border-l-[3px] border-bad bg-bad/10 py-3 pr-4 pl-4 text-sm text-bad">{error()}</p>
        </Show>

        {/* the ledger */}
        <Show
          when={!loading() || entries().length > 0}
          fallback={
            <div class="grid gap-1.5" role="status" aria-label="Loading the log">
              <For each={Array.from({ length: 8 })}>
                {() => <Skeleton class="h-9 w-full" />}
              </For>
            </div>
          }
        >
          <Show
            when={entries().length > 0}
            fallback={
              <div class="grid justify-items-start gap-3 border-t border-dashed border-border py-14 sm:grid-cols-[auto_1fr] sm:gap-x-8">
                <span aria-hidden="true" class="font-heading text-7xl leading-none font-bold text-transparent [-webkit-text-stroke:1px_var(--rule)]">00</span>
                <div class="grid content-center gap-1.5">
                  <p class="font-heading text-lg font-semibold">{hasFilters() ? "No entries match these filters" : "Nothing logged yet"}</p>
                  <p class="max-w-prose text-sm text-muted-foreground">{hasFilters() ? "Try clearing a filter." : "Approvals, publishes and sign-ins will show up here."}</p>
                  <Show when={hasFilters()}>
                    <Button variant="outline" size="sm" class="mt-2 w-fit" onClick={() => { setSearch(""); setParams({}, { replace: true }); }}>
                      <FilterX />Clear filters
                    </Button>
                  </Show>
                </div>
              </div>
            }
          >
            <div class="rounded-xl border bg-card/40" role="log" aria-label="Activity log" aria-live={live() ? "polite" : "off"}>
              <For each={groups()}>
                {(g) => (
                  <section aria-label={dayLabel(g.key, now())}>
                    <h2 class="sticky top-14 z-10 flex items-baseline gap-2 border-y bg-[color-mix(in_srgb,var(--muted)_94%,transparent)] px-4 py-1.5 font-mono text-xs font-semibold tracking-wide text-foreground backdrop-blur first:border-t-0 md:top-0">
                      {dayLabel(g.key, now())}
                      <span class="font-normal text-muted-foreground">{g.key} · {g.entries.length}</span>
                    </h2>
                    <ul>
                      <For each={g.entries}>
                        {(e) => (
                          <Row
                            e={e}
                            open={openIds().has(e.id)}
                            fresh={fresh().has(e.id)}
                            onToggle={() => setOpenIds((s) => {
                              const n = new Set(s);
                              if (n.has(e.id)) n.delete(e.id);
                              else n.add(e.id);
                              return n;
                            })}
                          />
                        )}
                      </For>
                    </ul>
                  </section>
                )}
              </For>
              <div class="border-t p-3 text-center font-mono text-xs text-muted-foreground">
                <Show
                  when={next()}
                  fallback={<>— start of log · {entries().length} {entries().length === 1 ? "entry" : "entries"} · kept 90 days —</>}
                >
                  <Button variant="outline" size="sm" onClick={loadMore} disabled={loadingMore()}>
                    {loadingMore() ? "Loading…" : "Load older entries"}
                  </Button>
                </Show>
              </div>
            </div>
          </Show>
        </Show>
      </div>
    </AppShell>
  );
}
