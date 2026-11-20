import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { ArrowRight, ArrowUpRight, FilterX, Film, Images, Music, RefreshCw, Search } from "lucide-solid";
import { toast } from "solid-sonner";

import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { PostPanel } from "@/components/post-panel";
import { ProgressTrack } from "@/components/progress-track";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import {
  ACTIVE_STATUSES, formatIST, KIND_LABEL, listPosts, PLATFORM_LABEL, syncTelegram, type Filters, type Group, type Item, type Kind,
  type PostsResponse,
} from "@/lib/posts";
import { stageOf } from "@/lib/stage";
import { cn, safeHref } from "@/lib/utils";

const ANY = "__any";
const PAGE_SIZE = 20;
const MAX_REFRESH_GROUPS = 500;
const STATUS_OPTIONS = ["pending", "approved", "publishing", "published", "failed", "regenerate", "rejected", "expired"];

// ---------------------------------------------------------------------------------------------
// Pieces of a row
// ---------------------------------------------------------------------------------------------
function PlatformMarks(props: { item: Item }) {
  return (
    <span class="relative z-10 flex flex-wrap gap-1">
      <For each={props.item.targets}>
        {(t) => {
          const r = () => props.item.platforms[t];
          const tone = () =>
            r()?.status === "published"
              ? "text-ok border-ok/40 hover:bg-ok/10"
              : r()?.status === "failed"
              ? "text-bad border-bad/45"
              : "text-muted-foreground border-border";
          const cls = () =>
            `inline-flex h-5 items-center gap-0.5 rounded-[4px] border px-1 font-mono text-[10px] font-medium tracking-wider uppercase transition-colors ${tone()}`;
          const href = () => safeHref(r()?.url);

          return (
            <Show
              when={href()}
              fallback={
                <span class={cls()} title={r()?.error ?? r()?.status ?? "not posted yet"}>
                  {t}
                </span>
              }
            >
              <a
                href={href()}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                class={cls()}
                title={`Open on ${t === "ig" ? "Instagram" : "YouTube"}`}
                aria-label={`Open on ${PLATFORM_LABEL[t]}`}
              >
                {t}
                <ArrowUpRight class="size-3" aria-hidden="true" />
              </a>
            </Show>
          );
        }}
      </For>
      <Show when={!props.item.targets.length}>
        <span class="text-xs text-muted-foreground">no platforms</span>
      </Show>
    </span>
  );
}

/** One format (reel, carousel or image reel) of a topic: what it is, where it stands, where it goes. */
function Lane(props: { item: Item | null; kind: Kind; now: number }) {
  const Icon = () => (props.kind === "reel" ? Film : props.kind === "image" ? Music : Images);
  const name = () => KIND_LABEL[props.kind];

  return (
    <Show
      when={props.item}
      fallback={
        <div class="grid content-start gap-1.5 opacity-60">
          <span class="label-mono flex items-center gap-1.5">
            {(() => {
              const I = Icon();
              return <I class="size-3.5" aria-hidden="true" />;
            })()}
            {name()}
          </span>
          <span class="text-xs text-muted-foreground">No {name().toLowerCase()} for this topic</span>
        </div>
      }
    >
      {(() => {
        const stage = () => stageOf(props.item!, formatIST(props.item!.publish_at), props.now);
        return (
          <div class="grid min-w-0 content-start gap-2">
            <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span class="label-mono flex items-center gap-1.5">
                {(() => {
                  const I = Icon();
                  return <I class="size-3.5" aria-hidden="true" />;
                })()}
                {name()}
              </span>
              <PlatformMarks item={props.item!} />
            </div>
            <ProgressTrack stage={stage()} />
          </div>
        );
      })()}
    </Show>
  );
}

/** Tiny contact sheet of whatever media exists: reel cover first, then the first carousel slides. */
function MediaStrip(props: { group: Group; class?: string; className?: string }) {
  const [broken, setBroken] = createSignal<Set<string>>(new Set());
  const cover = () => props.group.items.reel?.media.cover;
  const image = () => props.group.items.image?.media.image_cover;
  const slides = () => props.group.items.carousel?.media.carousel ?? [];
  const shots = () => [
    ...(cover() ? [{ src: cover()!, shape: "aspect-[9/16]" }] : []),
    ...(image() ? [{ src: image()!, shape: "aspect-[9/16]" }] : []),
    ...slides().slice(0, 2).map((src) => ({ src, shape: "aspect-[4/5]" })),
  ].filter((s) => !broken().has(s.src));

  const more = () => Math.max(0, slides().length - 2);

  return (
    <Show when={shots().length > 0}>
      <div aria-hidden="true" class={cn("flex items-end gap-1", props.class || props.className)}>
        <For each={shots()}>
          {(s) => (
            <img
              src={s.src}
              alt=""
              loading="lazy"
              draggable={false}
              onError={() => setBroken((b) => new Set(b).add(s.src))}
              class={cn("h-14 rounded-[5px] border border-border bg-sunken object-cover", s.shape)}
            />
          )}
        </For>
        <Show when={more() > 0}>
          <span class="pb-0.5 font-mono text-[10px] text-muted-foreground">+{more()}</span>
        </Show>
      </div>
    </Show>
  );
}

function TopicRow(props: { g: Group; now: number; selected: boolean; onOpen: () => void }) {
  const time = () => formatIST(props.g.publish_at, false);
  const past = () => new Date(props.g.publish_at).getTime() < props.now;

  return (
    <li
      class={cn(
        "group/row relative grid gap-x-6 gap-y-4 px-4 py-4 transition-colors duration-(--dur-fast) sm:px-5",
        "grid-cols-[3.75rem_minmax(0,1fr)] lg:grid-cols-[4rem_minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[4rem_minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)_auto]",
        props.selected ? "bg-selected" : "hover:bg-raised",
      )}
    >
      <span aria-hidden="true" class={cn("absolute inset-y-0 left-0 w-[3px] bg-signal transition-opacity", props.selected ? "opacity-100" : "opacity-0")} />
      <div class="grid content-start">
        <span class={cn("font-mono text-lg leading-none font-medium tabular-nums", past() ? "text-muted-foreground" : "text-foreground")}>
          {time()}
        </span>
        <span class="mt-1.5 text-xs text-muted-foreground">IST</span>
      </div>
      <div class="min-w-0">
        <button
          type="button"
          onClick={props.onOpen}
          aria-haspopup="dialog"
          class="text-left font-heading text-[15px] leading-snug font-medium text-balance outline-none after:absolute after:inset-0 after:content-[''] group-hover/row:text-primary focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-ring sm:text-base"
        >
          {props.g.topic}
        </button>
        <p class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-muted-foreground">
          <span>{props.g.category}</span>
          <Show when={props.g.versions > 1}>
            <span aria-hidden="true">·</span>
            <span>v{props.g.versions}</span>
          </Show>
        </p>
      </div>
      <div class="col-span-2 grid grid-cols-2 gap-x-5 gap-y-4 lg:col-span-2">
        <Lane item={props.g.items.reel ?? null} kind="reel" now={props.now} />
        <Show
          when={props.g.items.image && !props.g.items.carousel}
          fallback={<Lane item={props.g.items.carousel ?? null} kind="carousel" now={props.now} />}
        >
          <Lane item={props.g.items.image ?? null} kind="image" now={props.now} />
        </Show>
      </div>
      <MediaStrip group={props.g} class="col-span-2 xl:col-span-1 xl:self-center" />
    </li>
  );
}

// ---------------------------------------------------------------------------------------------
// Days
// ---------------------------------------------------------------------------------------------
const DAY_KEY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const DAY_NAME = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short" });
const MONTH = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", month: "short" });

function dayDiff(key: string, now: number) {
  const a = Date.parse(`${key}T00:00:00Z`);
  const b = Date.parse(`${DAY_KEY.format(now)}T00:00:00Z`);
  return Math.round((a - b) / 86400000);
}

function relative(diff: number) {
  return diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : null;
}

type Day = { key: string; at: string; groups: Group[] };
function byDay(groups: Group[]): Day[] {
  const out: Day[] = [];
  for (const g of groups) {
    const key = DAY_KEY.format(new Date(g.publish_at));
    const last = out[out.length - 1];
    if (last && last.key === key) last.groups.push(g);
    else out.push({ key, at: g.publish_at, groups: [g] });
  }
  return out;
}

function DayMark(props: { day: Day; now: number }) {
  const d = () => new Date(props.day.at);
  const rel = () => relative(dayDiff(props.day.key, props.now));
  const items = () => props.day.groups.reduce((n, g) => n + (g.items.reel ? 1 : 0) + (g.items.carousel ? 1 : 0) + (g.items.image ? 1 : 0), 0);

  return (
    <div class="flex items-baseline gap-3 lg:sticky lg:top-6 lg:grid lg:content-start lg:gap-1 lg:self-start">
      <span class="font-heading text-[2.5rem] leading-none font-semibold tracking-tight tabular-nums lg:text-5xl">{props.day.key.slice(8)}</span>
      <span class="grid gap-0.5 lg:mt-1">
        <span class="text-xs text-foreground/90">{DAY_NAME.format(d())} · {MONTH.format(d())}</span>
        <Show when={rel()}>
          <span class={cn("text-xs", rel() === "Today" ? "text-signal" : "text-muted-foreground")}>{rel()}</span>
        </Show>
      </span>
      <span class="ml-auto font-mono text-[11px] text-muted-foreground lg:mt-3 lg:ml-0">
        {props.day.groups.length} {props.day.groups.length === 1 ? "topic" : "topics"} · {items()} {items() === 1 ? "post" : "posts"}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The flow strip
// ---------------------------------------------------------------------------------------------
const SUMMARY = [
  { key: "approval", label: "Waiting for approval", status: "pending", tone: "text-wait", bar: "bg-wait", count: (c: PostsResponse["counts"]) => c.pending ?? 0 },
  { key: "scheduled", label: "Approved / publishing", status: "approved", tone: "text-go", bar: "bg-go", count: (c: PostsResponse["counts"]) => (c.approved ?? 0) + (c.publishing ?? 0) },
  { key: "live", label: "Live", status: "published", tone: "text-ok", bar: "bg-ok", count: (c: PostsResponse["counts"]) => c.published ?? 0 },
  { key: "failed", label: "Failed", status: "failed", tone: "text-bad", bar: "bg-bad", count: (c: PostsResponse["counts"]) => c.failed ?? 0 },
];

export default function Posts() {
  const [params, setParams] = useSearchParams();
  const filters = () => ({
    status: (params.status as string) || "",
    platform: (params.platform as string) || "",
    category: (params.category as string) || "",
    date_from: (params.date_from as string) || "",
    date_to: (params.date_to as string) || "",
    q: (params.q as string) || "",
  });

  const [data, setData] = createSignal<PostsResponse | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [loadingMore, setLoadingMore] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [loadMoreError, setLoadMoreError] = createSignal<string | null>(null);
  const [openId, setOpenId] = createSignal<string | null>((params.post as string) || null);
  const [now, setNow] = createSignal(Date.now());
  const [updatedAt, setUpdatedAt] = createSignal<number | null>(null);
  const [search, setSearch] = createSignal((params.q as string) || "");

  let abortCtrl: AbortController | null = null;
  let moreAbortCtrl: AbortController | null = null;
  let sentinelEl: HTMLDivElement | undefined;

  async function load(quiet = false) {
    abortCtrl?.abort();
    moreAbortCtrl?.abort();
    setLoadingMore(false);
    if (!quiet) setLoadMoreError(null);
    const ctrl = new AbortController();
    abortCtrl = ctrl;
    const loaded = data()?.groups.length ?? 0;
    const limit = quiet ? Math.min(MAX_REFRESH_GROUPS, Math.max(PAGE_SIZE, loaded)) : PAGE_SIZE;
    try {
      const res = await listPosts({ ...filters(), limit }, ctrl.signal);
      setData(res);
      setUpdatedAt(Date.now());
      setError(null);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(e instanceof ApiError ? e.message : "Couldn't load posts.");
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }

  async function loadMore() {
    const cur = data();
    if (!cur?.has_more || !cur.next_cursor || loadingMore()) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    moreAbortCtrl?.abort();
    const ctrl = new AbortController();
    moreAbortCtrl = ctrl;
    try {
      const res = await listPosts({ ...filters(), limit: PAGE_SIZE, cursor: cur.next_cursor }, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setData((prev) => {
        if (!prev) return res;
        const seen = new Set(prev.groups.map((g) => g.group_id));
        const extra = res.groups.filter((g) => !seen.has(g.group_id));
        return { ...res, groups: [...prev.groups, ...extra] };
      });
      setUpdatedAt(Date.now());
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setLoadMoreError(e instanceof ApiError ? e.message : "Couldn't load more posts.");
    } finally {
      if (!ctrl.signal.aborted) setLoadingMore(false);
    }
  }

  onMount(() => {
    syncTelegram()
      .then((r) => {
        if (r.changes.length) toast.info(`Applied ${r.changes.length} Telegram update(s)`);
      })
      .catch(() => {})
      .finally(() => load(true));

    const poll = setInterval(() => {
      const items = data()?.groups.flatMap((g) => Object.values(g.items)).filter(Boolean) as Item[] | undefined;
      const busy = items?.some((i) => ACTIVE_STATUSES.includes(i.status));
      const waiting = items?.some((i) => i.status === "pending" || i.status === "approved");
      if ((busy || waiting) && !document.hidden) {
        load(true);
      }
    }, 15000);

    const clock = setInterval(() => setNow(Date.now()), 60000);

    onCleanup(() => {
      clearInterval(poll);
      clearInterval(clock);
      abortCtrl?.abort();
      moreAbortCtrl?.abort();
    });
  });

  createEffect(() => {
    // Reload when filters change
    filters();
    load();
  });

  createEffect(() => {
    const el = sentinelEl;
    if (!el || !data()?.has_more || loading() || loadMoreError()) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore();
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    onCleanup(() => io.disconnect());
  });

  // Debounced search box -> ?q=
  createEffect(() => {
    const q = search();
    const t = setTimeout(() => setFilter("q", q.trim()), 300);
    onCleanup(() => clearTimeout(t));
  });

  function setFilter(key: keyof Filters | "post", value: string) {
    setParams({ [key]: value && value !== ANY ? value : undefined }, { replace: true });
  }

  function openPost(group: Group) {
    const id = (group.items.reel ?? group.items.carousel ?? group.items.image)!.id;
    setOpenId(id);
    setFilter("post", id);
  }

  const openGroup = createMemo(() => {
    const oid = openId();
    if (!oid) return null;
    return data()?.groups.find((g) => g.items.reel?.id === oid || g.items.carousel?.id === oid || g.items.image?.id === oid) ?? null;
  });

  const hasFilters = createMemo(() => ["status", "platform", "category", "date_from", "date_to", "q"].some((k) => !!params[k]));
  const pendingCount = createMemo(() => data()?.counts.pending ?? 0);
  const days = createMemo(() => byDay(data()?.groups ?? []));
  const clearFilters = () => {
    setSearch("");
    setParams({ post: openId() ?? undefined }, { replace: true });
  };

  return (
    <AppShell>
      <div class="mx-auto grid max-w-[78rem] gap-7 px-4 py-6 md:px-8 md:py-9">
        <PageHeader
          index="02"
          eyebrow="Run of show"
          title="Posts"
          lead={pendingCount() ? `${pendingCount()} waiting for approval. Nothing goes out until you say so.` : "Nothing waiting for approval"}
          meta={
            <Show when={updatedAt()}>
              <span class="font-mono text-[11px] text-muted-foreground" title="Refreshes by itself while posts are waiting or publishing">
                Updated {new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(updatedAt()!)} IST
              </span>
            </Show>
          }
          actions={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLoading(true);
                syncTelegram().catch(() => {}).finally(() => load(true));
              }}
            >
              <RefreshCw class={loading() ? "animate-spin" : ""} />
              Refresh
            </Button>
          }
        />

        <Show when={data()}>
          <div class="grid grid-cols-2 overflow-hidden rounded-xl border border-border sm:grid-cols-[1fr_auto_1fr_auto_1fr_1fr]" role="group" aria-label="Posts by stage">
            <For each={SUMMARY}>
              {(b, i) => {
                const n = () => b.count(data()!.counts);
                const active = () => filters().status === b.status;
                return (
                  <div class="contents">
                    <Show when={i() > 0 && i() < 3}>
                      <span aria-hidden="true" class="hidden items-center text-muted-foreground/60 sm:flex">
                        <ArrowRight class="size-4" />
                      </span>
                    </Show>
                    <button
                      type="button"
                      aria-pressed={active()}
                      onClick={() => setFilter("status", active() ? "" : b.status)}
                      class={cn(
                        "relative grid gap-1 px-4 py-4 text-left transition-colors duration-(--dur-fast) focus-visible:outline-offset-[-2px] sm:px-5",
                        "border-border",
                        i() % 2 === 0 && "max-sm:border-r",
                        i() >= 2 && "max-sm:border-t",
                        i() === 3 && "sm:border-l sm:border-dashed sm:bg-[color-mix(in_srgb,var(--bad)_3%,transparent)]",
                        active() ? "bg-raised" : "hover:bg-raised",
                      )}
                    >
                      <span aria-hidden="true" class={cn("absolute inset-x-0 top-0 h-0.5 transition-opacity", b.bar, active() ? "opacity-100" : "opacity-0")} />
                      <span class={cn("font-mono text-[1.75rem] leading-none font-medium tabular-nums", n() ? b.tone : "text-muted-foreground")}>
                        {String(n()).padStart(2, "0")}
                      </span>
                      <span class="label-mono">{b.label}</span>
                    </button>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>

        {/* filters */}
        <div class="grid gap-3">
          <div class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <div class="relative col-span-2 sm:w-60">
              <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                value={search()}
                onInput={(e) => setSearch(e.currentTarget.value)}
                placeholder="Search topics"
                class="pl-9"
                aria-label="Search topics"
              />
            </div>
            <Select<string>
              value={filters().status || ANY}
              onChange={(v) => setFilter("status", v === ANY ? "" : (String(v) ?? ""))}
              options={[ANY, ...STATUS_OPTIONS]}
              itemComponent={(itemProps) => {
                const val = itemProps.item.rawValue as string;
                return (
                  <SelectItem item={itemProps.item}>
                    {val === ANY
                      ? "Any status"
                      : `${val.charAt(0).toUpperCase() + val.slice(1)}${data()?.counts[val as keyof typeof data] ? ` (${data()?.counts[val as keyof typeof data]})` : ""}`}
                  </SelectItem>
                );
              }}
            >
              <SelectTrigger class="w-full sm:w-40" aria-label="Status">
                <SelectValue<string>>
                  {(state) => {
                    const v = state.selectedOption();
                    if (!v || v === ANY) return "Any status";
                    return v.charAt(0).toUpperCase() + v.slice(1);
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent />
            </Select>

            <Select<string>
              value={filters().platform || ANY}
              onChange={(v) => setFilter("platform", v === ANY ? "" : (String(v) ?? ""))}
              options={[ANY, "ig", "yt"]}
              itemComponent={(itemProps) => {
                const val = itemProps.item.rawValue as string;
                return (
                  <SelectItem item={itemProps.item}>
                    {val === ANY ? "Any platform" : val === "ig" ? "Instagram" : "YouTube"}
                  </SelectItem>
                );
              }}
            >
              <SelectTrigger class="w-full sm:w-36" aria-label="Platform">
                <SelectValue<string>>
                  {(state) => {
                    const v = state.selectedOption();
                    if (!v || v === ANY) return "Any platform";
                    return v === "ig" ? "Instagram" : "YouTube";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent />
            </Select>

            <Select<string>
              value={filters().category || ANY}
              onChange={(v) => setFilter("category", v === ANY ? "" : (String(v) ?? ""))}
              options={[ANY, ...(data()?.categories ?? [])]}
              itemComponent={(itemProps) => {
                const val = itemProps.item.rawValue as string;
                return (
                  <SelectItem item={itemProps.item}>
                    {val === ANY ? "Any category" : val}
                  </SelectItem>
                );
              }}
            >
              <SelectTrigger class="col-span-2 w-full sm:col-span-1 sm:w-40" aria-label="Category">
                <SelectValue<string>>
                  {(state) => {
                    const v = state.selectedOption();
                    if (!v || v === ANY) return "Any category";
                    return v;
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent />
            </Select>

            <div class="col-span-2 flex flex-col gap-2 min-[375px]:grid min-[375px]:grid-cols-[1fr_auto_1fr] min-[375px]:items-center sm:flex sm:flex-row">
              <Input
                type="date"
                value={filters().date_from ?? ""}
                onChange={(e) => setFilter("date_from", e.currentTarget.value)}
                aria-label="From date"
                class="w-full sm:w-38"
              />
              <span aria-hidden="true" class="text-center font-mono text-xs text-muted-foreground min-[375px]:text-left">
                to
              </span>
              <Input
                type="date"
                value={filters().date_to ?? ""}
                onChange={(e) => setFilter("date_to", e.currentTarget.value)}
                aria-label="To date"
                class="w-full sm:w-38"
              />
            </div>

            <Show when={hasFilters()}>
              <Button variant="ghost" size="sm" class="col-span-2 sm:col-span-1" onClick={clearFilters}>
                <FilterX />
                Clear
              </Button>
            </Show>

            <Show when={data()}>
              {(d) => {
                const total = () => d().total;
                const groupsLen = () => d().groups.length;
                return (
                  <span class="col-span-2 font-mono text-[11px] text-muted-foreground sm:ml-auto" aria-live="polite">
                    {total() != null && total()! > groupsLen()
                      ? `${groupsLen()} of ${total()}`
                      : groupsLen()}{" "}
                    {(total() ?? groupsLen()) === 1 ? "topic" : "topics"}{hasFilters() ? " match" : ""}
                  </span>
                );
              }}
            </Show>
          </div>
        </div>

        <Show when={error()}>
          <p role="alert" class="border-l-[3px] border-bad bg-bad/10 py-3 pr-4 pl-4 text-sm text-bad">
            {error()}
          </p>
        </Show>

        <Show when={loading() && !data()}>
          <div class="grid gap-px overflow-hidden rounded-xl border border-border" role="status" aria-label="Loading posts">
            <For each={[0, 1, 2]}>
              {() => (
                <div class="grid grid-cols-[4rem_1fr] gap-6 p-5 lg:grid-cols-[4rem_1.25fr_1fr_1fr]">
                  <Skeleton class="h-5 w-12" />
                  <div class="grid gap-2"><Skeleton class="h-4 w-4/5" /><Skeleton class="h-3 w-24" /></div>
                  <Skeleton class="hidden h-10 lg:block" /><Skeleton class="hidden h-10 lg:block" />
                </div>
              )}
            </For>
          </div>
        </Show>

        <Show when={data() && !data()!.groups.length}>
          <div class="grid justify-items-start gap-3 border-t border-dashed border-border py-14 sm:grid-cols-[auto_1fr] sm:gap-x-8">
            <span aria-hidden="true" class="font-heading text-7xl leading-none font-bold text-transparent [-webkit-text-stroke:1px_var(--rule)]">00</span>
            <div class="grid content-center gap-1.5">
              <p class="font-heading text-lg font-semibold">{hasFilters() ? "No posts match these filters" : "No posts yet"}</p>
              <p class="max-w-prose text-sm text-muted-foreground">
                {hasFilters() ? "Try clearing a filter." : "New posts appear here after the daily generation runs."}
              </p>
              <Show when={hasFilters()}>
                <Button variant="outline" size="sm" class="mt-2 w-fit" onClick={clearFilters}>
                  <FilterX />Clear filters
                </Button>
              </Show>
            </div>
          </div>
        </Show>

        <Show when={data() && data()!.groups.length > 0}>
          <div class="grid gap-10">
            <For each={days()}>
              {(day) => (
                <section
                  aria-label={`${relative(dayDiff(day.key, now())) ?? ""} ${formatIST(day.at).split(",")[0]}`.trim()}
                  class="grid gap-4 lg:grid-cols-[7.5rem_minmax(0,1fr)] lg:gap-8"
                >
                  <DayMark day={day} now={now()} />
                  <ol class="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card/40">
                    <For each={day.groups}>
                      {(g) => (
                        <TopicRow
                          g={g}
                          now={now()}
                          selected={!!openGroup() && openGroup()!.group_id === g.group_id}
                          onOpen={() => openPost(g)}
                        />
                      )}
                    </For>
                  </ol>
                </section>
              )}
            </For>
            <Show when={loadingMore()}>
              <div class="grid gap-px overflow-hidden rounded-xl border border-border" role="status" aria-label="Loading more posts">
                <For each={[0, 1]}>
                  {() => (
                    <div class="grid grid-cols-[4rem_1fr] gap-6 p-5 lg:grid-cols-[4rem_1.25fr_1fr_1fr]">
                      <Skeleton class="h-5 w-12" />
                      <div class="grid gap-2"><Skeleton class="h-4 w-4/5" /><Skeleton class="h-3 w-24" /></div>
                      <Skeleton class="hidden h-10 lg:block" /><Skeleton class="hidden h-10 lg:block" />
                    </div>
                  )}
                </For>
              </div>
            </Show>
            <Show when={data()!.has_more}>
              <div ref={sentinelEl} class="flex flex-col items-center gap-3 py-2">
                <Show when={loadMoreError()}>
                  <p role="alert" class="text-xs text-bad">{loadMoreError()}</p>
                </Show>
                <Button variant="outline" size="sm" onClick={loadMore} disabled={loadingMore()}>
                  {loadingMore() ? "Loading…" : loadMoreError() ? "Retry loading more" : "Load more"}
                </Button>
              </div>
            </Show>
          </div>
        </Show>
      </div>

      <PostPanel
        group={openGroup()}
        open={!!openGroup()}
        onOpenChange={(o) => { if (!o) { setOpenId(null); setFilter("post", ""); } }}
        onChanged={() => load(true)}
        publishingEnabled={data()?.publishing_enabled ?? false}
      />
    </AppShell>
  );
}
