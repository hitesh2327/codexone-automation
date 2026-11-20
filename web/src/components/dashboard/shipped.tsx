import { For, Show } from "solid-js";
import { A } from "@solidjs/router";
import { CircleCheck, CircleX, ExternalLink, Film, Images, Sparkles, TriangleAlert, ShieldCheck, ThumbsUp, ThumbsDown, RefreshCw, Hourglass, Clapperboard } from "lucide-solid";

import { FEED_VERB, agoLabel, pctText, ratioText, stampIST, timeIST, type Overview } from "@/lib/dashboard-format";
import { cn, safeHref } from "@/lib/utils";
import { DEMO_TIP, Empty, MONO, TEXT, Unavailable, useDash } from "./primitives";

const PLATFORM_NOTE: Record<string, string> = { private: "Private: not public yet", unlisted: "Unlisted: only people with the link", public: "Public" };

export function Platforms(props: { data: Overview }) {
  const dash = useDash();
  const p = () => props.data.platforms;

  return (
    <Show when={p().ok} fallback={<Unavailable what="Platform results" />}>
      <div class="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        <For each={p().items}>
          {(pl) => (
            <article aria-label={pl.name} class="min-w-0 rounded-3xl bg-card ring-1 ring-border">
              <header class="flex items-start justify-between gap-3 border-b p-4 sm:p-5">
                <div>
                  <h3 class="font-heading font-semibold">{pl.platform === "ig" ? "Instagram" : "YouTube Shorts"}</h3>
                  <p class="mt-1 text-xs text-muted-foreground">
                    <span class={cn("font-mono", TEXT.ok)}>{pl.published}</span> published ·{" "}
                    <span class={cn("font-mono", pl.failed ? TEXT.bad : "")}>{pl.failed}</span> failed ·{" "}
                    <span class="font-mono">{pl.skipped}</span> skipped
                  </p>
                </div>
                <div class="text-right">
                  <p class="font-heading text-2xl leading-none font-semibold">{pctText(pl.success)}</p>
                  <p class="mt-1 font-mono text-[10px] text-muted-foreground">{pl.success.den ? ratioText(pl.success) : "no data"}{pl.success.den && !pl.success.judged ? " · too few to judge" : ""}</p>
                </div>
              </header>
              <Show
                when={pl.recent.length > 0}
                fallback={<Empty title="Nothing published here yet" class="border-0" />}
              >
                <ul class="divide-y">
                  <For each={pl.recent}>
                    {(r) => (
                      <li class="flex items-center gap-3 px-4 py-3 sm:px-5">
                        <span aria-hidden class="text-muted-foreground">
                          {r.kind === "reel" ? <Film class="size-4" /> : <Images class="size-4" />}
                        </span>
                        <div class="min-w-0 flex-1">
                          <p class="truncate text-sm">{r.topic}</p>
                          <p class="text-xs text-muted-foreground">
                            {r.at ? agoLabel(r.at, dash.now) : "—"}
                            {r.privacy && (
                              <span class={cn("ml-2 rounded border px-1 py-px text-[10px]", r.privacy === "private" && "border-wait/50 text-wait")} title={PLATFORM_NOTE[r.privacy]}>
                                {r.privacy}{r.privacy === "private" ? " · not public" : ""}
                              </span>
                            )}
                          </p>
                        </div>
                        {safeHref(r.url) && !dash.demo ? (
                          <a href={safeHref(r.url)} target="_blank" rel="noopener noreferrer" class="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs text-primary hover:bg-muted">
                            Open<ExternalLink class="size-3" aria-hidden /><span class="sr-only"> on {pl.name} (new tab)</span>
                          </a>
                        ) : (
                          <span class="px-2 text-xs text-muted-foreground" title={dash.demo ? DEMO_TIP : "No link recorded"}>{dash.demo ? "sample" : "no link"}</span>
                        )}
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </article>
          )}
        </For>
      </div>
    </Show>
  );
}

const GLYPH: Record<string, string> = { AI: "AI", SystemDesign: "SD", DSA: "DSA", Interview: "IV", OS: "OS", Dev: "DEV" };

/** Used when there's no slide thumbnail (always, in the demo): a typographic tile, never a fake image. */
function Poster(props: { category: string; index: number }) {
  return (
    <div class="relative grid h-full w-full content-between overflow-hidden bg-[color-mix(in_srgb,var(--brand-primary)_7%,var(--brand-bg))] p-2.5">
      <span class="truncate font-mono text-[10px] tracking-wider text-primary uppercase">{props.category === "SystemDesign" ? "Sys design" : props.category || "topic"}</span>
      <span aria-hidden class="font-heading text-4xl leading-none font-bold text-transparent [-webkit-text-stroke:1px_color-mix(in_srgb,var(--brand-primary)_55%,transparent)]">{GLYPH[props.category] ?? (props.category.slice(0, 3).toUpperCase() || "·")}</span>
      <span aria-hidden class="absolute right-2.5 bottom-2 font-mono text-[10px] text-muted-foreground">{String(props.index + 1).padStart(2, "0")}</span>
    </div>
  );
}

export function Gallery(props: { data: Overview }) {
  const dash = useDash();
  const r = () => props.data.recent_posts;

  return (
    <Show when={r().ok} fallback={<Unavailable what="Recently shipped" />}>
      <Show when={r().items.length > 0} fallback={<Empty title="Nothing has gone live yet">The last eight topics appear here, newest first.</Empty>}>
        <ul tabIndex={dash.demo ? 0 : undefined} class="relative flex snap-x gap-3 overflow-x-auto rounded-lg pb-2 [scrollbar-width:thin] lg:grid lg:grid-cols-8 lg:overflow-visible" aria-label="Last topics that went live">
          <For each={r().items}>
            {(it, idx) => {
              const inner = () => (
                <>
                  <div class="aspect-[4/5] overflow-hidden rounded-lg border bg-muted">
                    {it.thumb && !dash.demo ? (
                      <img src={it.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" class="size-full object-cover" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                    ) : (
                      <Poster category={it.category} index={idx()} />
                    )}
                  </div>
                  <div class="mt-2 grid gap-1">
                    <p class="line-clamp-2 text-xs leading-snug font-medium">{it.topic}</p>
                    <p class="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span>{it.at ? agoLabel(it.at, dash.now) : "—"}</span>
                    </p>
                    <p class="flex flex-wrap gap-1">
                      <For each={it.chips}>
                        {(c) => (
                          <span class={cn("inline-flex items-center gap-0.5 rounded border px-1.5 py-px font-mono text-[10px] uppercase", c.status === "published" ? "border-ok/40 text-ok" : c.status === "failed" ? "border-bad/40 text-bad" : "text-muted-foreground")}>
                            {c.platform}{c.kind === "reel" ? " reel" : " post"}<span class="sr-only"> {c.status}</span>
                          </span>
                        )}
                      </For>
                    </p>
                  </div>
                </>
              );
              return (
                <li class="w-32 shrink-0 snap-start lg:w-auto">
                  {dash.demo ? (
                    <div title={DEMO_TIP}>{inner()}</div>
                  ) : (
                    <A href={`/posts?post=${encodeURIComponent(it.post_id)}`} class="block rounded-lg">{inner()}</A>
                  )}
                </li>
              );
            }}
          </For>
        </ul>
      </Show>
    </Show>
  );
}

const FEED_ICON: Record<string, typeof Sparkles> = {
  "post.generated": Sparkles, "post.regenerated": RefreshCw, "post.approved": ThumbsUp, "post.scheduled": Hourglass,
  "post.rejected": ThumbsDown, "post.published": CircleCheck, "publish.failed": CircleX, "post.expired": Hourglass,
  "generate.finished": Clapperboard, "generate.failed": TriangleAlert,
};

const VERB_PREFIX = /^(published|approved|rejected|generated|regenerated|scheduled)\s+/i;
const TAG_TONE: Record<string, string> = {
  "post.published": "text-ok", "publish.failed": "text-bad", "generate.failed": "text-bad",
  "post.approved": "text-primary", "post.scheduled": "text-primary", "post.rejected": "text-muted-foreground", "post.expired": "text-muted-foreground",
};

/** The last 15 things that happened, as a ledger: time, what, who. Actors are role labels only. */
export function Feed(props: { data: Overview }) {
  const dash = useDash();
  const a = () => props.data.activity;

  return (
    <Show when={a().ok} fallback={<Unavailable what="The activity feed" />}>
      <div class="rounded-3xl bg-card ring-1 ring-border">
        <div class="flex flex-wrap items-center justify-between gap-x-4 border-b px-4 py-2 sm:px-5">
          <p class={MONO}>Activity ledger · last {a().items.length}</p>
          {dash.demo ? (
            <span class="text-xs text-muted-foreground" title={DEMO_TIP}>Logs off in the demo</span>
          ) : (
            <A href="/logs" class="inline-flex min-h-9 items-center text-xs text-primary underline-offset-4 hover:underline">View all in Logs</A>
          )}
        </div>
        <Show
          when={a().items.length > 0}
          fallback={<Empty title="Activity will appear here" class="border-0">Approvals, publishes and failures are listed as they happen.</Empty>}
        >
          <ol class="divide-y divide-dashed font-mono text-xs">
            <For each={a().items}>
              {(e) => {
                const Icon = FEED_ICON[e.event] ?? ShieldCheck;
                const msg = e.message.replace(VERB_PREFIX, "");
                return (
                  <li class="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 px-4 py-2.5 sm:grid-cols-[4.5rem_minmax(0,1fr)_5.5rem] sm:px-5">
                    <time dateTime={e.at} title={`${stampIST(e.at)} IST`} class="text-muted-foreground tabular-nums">
                      {timeIST(e.at)}<span class="block text-[10px] text-muted-foreground">{agoLabel(e.at, dash.now)}</span>
                    </time>
                    <p class="min-w-0 font-sans text-sm leading-snug break-words">
                      <span class={cn("mr-1.5 inline-flex items-center gap-1 font-mono text-[10px] tracking-wide uppercase", TAG_TONE[e.event] ?? "text-muted-foreground")}>
                        <Icon class="size-3" aria-hidden />{FEED_VERB[e.event] ?? e.event}
                      </span>
                      <span class="text-foreground/85">{msg ? msg.charAt(0).toUpperCase() + msg.slice(1) : ""}</span>
                      <span class="mt-0.5 block font-mono text-[10px] text-muted-foreground sm:hidden">by {e.actor}</span>
                    </p>
                    <span class="hidden text-right text-[11px] text-muted-foreground sm:block">{e.actor}</span>
                  </li>
                );
              }}
            </For>
          </ol>
        </Show>
      </div>
    </Show>
  );
}

/** Honest placeholder: the product does not measure reach or followers, so no figures are shown. */
export function Roadmap() {
  return (
    <aside class="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
      <span class={cn(MONO, "rounded border px-1.5 py-px text-[10px]")}>On the roadmap</span>
      <span>Engagement analytics. Likes, reach and follower growth are not measured yet, so nothing is shown here rather than something made up.</span>
    </aside>
  );
}
