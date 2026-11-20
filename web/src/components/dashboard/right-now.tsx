import { createSignal, For, Show } from "solid-js";
import { A } from "@solidjs/router";
import { ArrowRight, CircleAlert, Clock3, Film, Images, ShieldCheck, TriangleAlert } from "lucide-solid";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { agoLabel, fmtMinutes, headline, stampIST, timeIST, untilLabel, type Overview, type Severity } from "@/lib/dashboard-format";
import { formatIST } from "@/lib/posts";
import { stageOf } from "@/lib/stage";
import { cn } from "@/lib/utils";
import { BG, DEMO_TIP, MONO, SampleMark, TEXT, Unavailable, useDash } from "./primitives";

const SEV: Record<Severity, { icon: typeof CircleAlert; tone: "bad" | "wait" | "idle"; word: string }> = {
  high: { icon: CircleAlert, tone: "bad", word: "Urgent" },
  medium: { icon: TriangleAlert, tone: "wait", word: "Soon" },
  low: { icon: Clock3, tone: "idle", word: "Waiting" },
};

/** An action that deep-links into Posts/Logs; in the demo it is a disabled button with an explanation. */
function ActionLink(props: { to: string; label: string }) {
  const dash = useDash();
  if (dash.demo) {
    return (
      <Tooltip>
        <TooltipTrigger
          tabIndex={0}
          class="inline-flex"
          aria-label={`${props.label} (${DEMO_TIP})`}
        >
          <Button variant="outline" size="sm" disabled class="pointer-events-none">{props.label}</Button>
        </TooltipTrigger>
        <TooltipContent>{DEMO_TIP}</TooltipContent>
      </Tooltip>
    );
  }
  return (
    <Button variant="outline" size="sm" class="min-h-9">
      <A href={props.to} class="flex items-center gap-1.5">{props.label}<ArrowRight class="size-3.5" /></A>
    </Button>
  );
}

const PEEK = 2; // rows shown before "show all" on wide screens (one on a phone, so the numbers stay on the first screen)

function Attention(props: { a: Overview["attention"] }) {
  const dash = useDash();
  const [open, setOpen] = createSignal(false);

  if (!props.a.ok) {
    return (
      <div role="alert" class="border-l-[3px] border-bad bg-bad/10 py-3 pr-4 pl-4 text-sm">
        <p class="font-medium text-bad">Couldn't check what needs you.</p>
        <p class="mt-1 text-muted-foreground">This is not an all-clear. Open Posts to look yourself.</p>
        <Button variant="outline" size="sm" class="mt-3">
          <A href="/posts" class="flex items-center gap-1.5">Open Posts<ArrowRight class="size-3.5" /></A>
        </Button>
      </div>
    );
  }
  if (!props.a.items.length) {
    return (
      <div class="flex items-center gap-3 rounded-xl border border-ok/30 bg-ok-solid/[0.07] p-4">
        <span class="grid size-10 shrink-0 place-items-center rounded-full bg-ok-solid/20 text-ok">
          <ShieldCheck class="size-5" aria-hidden />
        </span>
        <div>
          <p class="font-medium">Nothing needs you.</p>
          <p class="text-sm text-muted-foreground">{props.a.last_decision_at ? `Last decision ${agoLabel(props.a.last_decision_at, dash.now)}.` : "No decisions yet."}</p>
        </div>
      </div>
    );
  }
  const hiddenWide = () => Math.max(0, props.a.items.length - PEEK);
  const hiddenPhone = () => props.a.items.length - 1;

  return (
    <div>
      <p class="mb-2 flex items-center gap-2 text-sm font-medium">
        What needs you<span aria-hidden class="h-px flex-1 bg-border" /><span class="text-xs font-normal text-muted-foreground">most urgent first</span>
      </p>
      <ol id="attention-list" class="border-y border-rule">
        <For each={props.a.items}>
          {(it, i) => {
            const s = SEV[it.severity];
            const Icon = s.icon;
            const tucked = () => !open() && (i() >= PEEK ? "hidden" : i() >= 1 ? "hidden sm:flex" : "");
            return (
              <li class={cn("flex items-center gap-3 border-t px-1 py-3 first:border-t-0", tucked() || "flex")}>
                <span class={cn("hidden size-8 shrink-0 place-items-center rounded-[10px] border sm:grid", TEXT[s.tone], it.severity === "high" ? "border-bad/40 bg-bad/10" : it.severity === "medium" ? "border-wait/40 bg-wait/10" : "border-border bg-muted/50")}>
                  <Icon class="size-4" aria-hidden />
                </span>
                <div class="min-w-0 flex-1">
                  <p class="text-sm leading-snug font-medium"><span class="sr-only">{s.word}: </span>{it.title}</p>
                  <p class="mt-0.5 text-xs leading-snug text-muted-foreground">
                    <span class={cn("text-[11px] font-semibold", TEXT[s.tone])}>{s.word}</span>
                    <span aria-hidden> · </span>{it.detail}
                    <span class="whitespace-nowrap"><span aria-hidden> · </span><span class="sr-only">waiting for </span>{fmtMinutes(it.age_min)}</span>
                  </p>
                </div>
                <ActionLink to={it.action.to} label={it.action.label} />
              </li>
            );
          }}
        </For>
      </ol>
      <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <Show when={hiddenPhone() > 0}>
          <button
            type="button"
            aria-expanded={open()}
            aria-controls="attention-list"
            onClick={() => setOpen((o) => !o)}
            class={cn("min-h-9 rounded-md text-primary underline-offset-4 hover:underline", !hiddenWide() && "sm:hidden")}
          >
            {open() ? (
              "Show fewer"
            ) : (
              <>
                <span class="sm:hidden">Show {hiddenPhone()} more</span>
                <span class="hidden sm:inline">Show {hiddenWide()} more</span>
              </>
            )}
          </button>
        </Show>
        <Show when={props.a.total > props.a.items.length}>
          <span>
            +{props.a.total - props.a.items.length} beyond these.{" "}
            <Show when={!dash.demo}>
              <A href="/posts" class="text-primary underline-offset-4 hover:underline">Open Posts</A>
            </Show>
          </span>
        </Show>
      </div>
    </div>
  );
}

function Chip(props: { icon: typeof Film; label: string; chip: NonNullable<Overview["next_slots"]["items"][number]["reel"]>; now: number }) {
  const stage = () => stageOf({ ...props.chip, platforms: props.chip.platforms as never, publish_at: props.chip.publish_at ?? new Date().toISOString(), status: props.chip.status as never }, formatIST(props.chip.publish_at, false), props.now);
  return (
    <span class="inline-flex items-center gap-1.5 rounded-[4px] border bg-background/60 px-2 py-0.5 text-xs" title={stage().note}>
      <props.icon class="size-3 text-muted-foreground" aria-hidden />
      <span class="text-muted-foreground">{props.label}</span>
      <span aria-hidden class={cn("size-1.5 rounded-full", BG[stage().tone])} />
      <span class={cn("font-medium", TEXT[stage().tone])}>{stage().title}</span>
    </span>
  );
}

function NextSlots(props: { n: Overview["next_slots"] }) {
  const dash = useDash();
  if (!props.n.ok) return <Unavailable what="The slot timeline" />;
  if (!props.n.items.length) return <p class="text-sm text-muted-foreground">{props.n.configured ? "No upcoming slots." : "No posting slots are configured."}</p>;
  return (
    <ol class="relative grid gap-5">
      <span aria-hidden class="absolute top-2 bottom-2 left-[5px] w-px bg-border" />
      <For each={props.n.items}>
        {(s, i) => (
          <li class="relative pl-6">
            <span aria-hidden class={cn("absolute top-1.5 left-0 size-[11px] rounded-full border-2 bg-background", i() === 0 ? "border-primary shadow-[0_0_0_4px_color-mix(in_srgb,var(--brand-primary)_18%,transparent)]" : "border-muted-foreground/50")} />
            <div class="flex flex-wrap items-baseline gap-x-3">
              <span class="font-mono text-xl font-semibold tabular-nums">{s.label}</span>
              <span class={cn("text-sm", i() === 0 ? "font-medium text-primary" : "text-muted-foreground")}>{untilLabel(s.slot_at, dash.now)}</span>
              <span class={cn(MONO, "text-[10px]")}>{new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" }).format(new Date(s.slot_at))} IST</span>
            </div>
            <Show
              when={s.generated}
              fallback={
                <p class="mt-1 text-sm text-muted-foreground">
                  Not generated yet{s.generation_starts ? ` · generation starts about ${timeIST(s.generation_starts)}` : ""}
                </p>
              }
            >
              <p class="mt-1 text-sm leading-snug">{s.topic}{s.category && <span class="text-muted-foreground"> · {s.category}</span>}</p>
              <div class="mt-1.5 flex flex-wrap gap-1.5">
                {s.reel && <Chip icon={Film} label="Reel" chip={s.reel} now={dash.now} />}
                {s.carousel && <Chip icon={Images} label="Carousel" chip={s.carousel} now={dash.now} />}
              </div>
            </Show>
          </li>
        )}
      </For>
    </ol>
  );
}

/** Band A: the one sentence (status + reason + next slot countdown) and what needs you. */
export function RightNow(props: { data: Overview }) {
  const dash = useDash();
  const h = () => headline(props.data.status, dash.now);

  return (
    <section aria-labelledby="now-h" class="relative">
      <SampleMark />
      <div class="grid content-start gap-5 py-1 sm:gap-6">
        <div>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 pr-20">
            <span class={cn("inline-flex items-center gap-1.5 rounded-[4px] border border-current/40 px-2 py-0.5 text-xs font-medium", TEXT[h().tone])}>
              <span aria-hidden class={cn("size-1.5 rounded-full", BG[h().tone], h().tone === "ok" && "motion-safe:animate-pulse")} />
              {h().label}
            </span>
            <span class={cn(MONO, "text-[10px]")}>as of <span class="sm:hidden">{timeIST(props.data.generated_at)}</span><span class="max-sm:hidden">{stampIST(props.data.generated_at)}</span> IST</span>
          </div>
          <h2 id="now-h" aria-live="polite" class="mt-3 font-heading text-[2.4rem] leading-[1] font-semibold tracking-tight sm:text-5xl 2xl:text-6xl">{h().title}</h2>
          <p class="mt-3 max-w-xl text-sm text-muted-foreground sm:text-base">{h().sub}</p>
        </div>
        <Attention a={props.data.attention} />
      </div>
    </section>
  );
}

/** Band B, right: the next four slots as a timeline. */
export function NextSlotsCard(props: { data: Overview }) {
  return (
    <section aria-labelledby="next-h" class="relative rounded-3xl bg-card p-5 ring-1 ring-border sm:p-6">
      <SampleMark />
      <h2 id="next-h" class="mb-5 font-heading text-lg font-semibold tracking-tight">Going out next</h2>
      <NextSlots n={props.data.next_slots} />
    </section>
  );
}
