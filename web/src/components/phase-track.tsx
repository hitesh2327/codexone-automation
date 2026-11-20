import { For } from "solid-js";
import { Ban, Check, CircleSlash, LoaderCircle, Minus, TriangleAlert, X } from "lucide-solid";

import { cn } from "@/lib/utils";
import { PHASES, STATUS_LABEL, phaseSentence, stepStates, type Job, type JobStatus, type StepState } from "@/lib/generate-format";

const BAR: Record<StepState, string> = {
  done: "bg-primary",
  current: "bg-primary animate-pulse motion-reduce:animate-none",
  failed: "bg-bad",
  skipped: "bg-muted-foreground/25",
  todo: "bg-border",
};

const STATE_WORD: Record<StepState, string> = {
  done: "done", current: "in progress", failed: "stopped here", skipped: "not needed", todo: "waiting",
};

const BADGE: Record<JobStatus, string> = {
  queued: "bg-wait/10 text-wait border-wait/35",
  running: "bg-go/10 text-go border-go/35",
  succeeded: "bg-ok/10 text-ok border-ok/35",
  failed: "bg-bad/10 text-bad border-bad/40",
  skipped: "bg-muted text-muted-foreground border-border",
  cancelled: "bg-muted text-muted-foreground border-border",
};

const ICON: Record<JobStatus, typeof Check> = {
  queued: LoaderCircle, running: LoaderCircle, succeeded: Check, failed: TriangleAlert, skipped: CircleSlash, cancelled: Ban,
};

/** Status as an icon + word (never colour alone), in StatusBadge's squared-tag shape. */
export function JobStatusBadge(props: { status: JobStatus; class?: string; className?: string }) {
  const Icon = ICON[props.status];
  const spin = () => props.status === "queued" || props.status === "running";
  return (
    <span class={cn("inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-[4px] border px-1.5 text-[11px] leading-none font-medium", BADGE[props.status], props.class || props.className)}>
      <Icon class={cn("size-3", spin() && "animate-spin motion-reduce:animate-none")} aria-hidden />
      {STATUS_LABEL[props.status]}
    </span>
  );
}

/**
 * The run's seven phases as one segmented bar. Phone: the bar plus the current phase in words (no labels
 * to squeeze). Wider: every phase is labelled under its segment. The sentence below is a polite live region,
 * so a screen reader hears each phase change.
 */
export function PhaseTrack(props: { job: Job }) {
  const states = () => stepStates(props.job);
  const sentence = () => phaseSentence(props.job);
  const bad = () => props.job.status === "failed" || props.job.status === "cancelled";

  return (
    <div class="grid gap-2">
      <ol class="grid grid-cols-7 gap-1" aria-label="Pipeline phases">
        <For each={PHASES}>
          {(p, i) => {
            const st = () => states()[i()];
            return (
              <li class="grid min-w-0 gap-1.5" aria-current={st() === "current" ? "step" : undefined}>
                <span class={cn("h-1.5 rounded-full transition-colors", BAR[st()])} aria-hidden />
                <span class={cn(
                  "hidden items-center gap-1 truncate text-[11px] leading-none sm:flex",
                  st() === "current" ? "font-medium text-primary" : st() === "failed" ? "font-medium text-bad" : "text-muted-foreground",
                  st() === "skipped" && "line-through decoration-muted-foreground/40"
                )}>
                  {st() === "done" ? <Check class="size-3 shrink-0" aria-hidden />
                    : st() === "failed" ? <X class="size-3 shrink-0" aria-hidden />
                    : st() === "skipped" ? <Minus class="size-3 shrink-0" aria-hidden /> : null}
                  <span class="truncate">{p.label}</span>
                </span>
                <span class="sr-only">{p.verb}: {STATE_WORD[st()]}</span>
              </li>
            );
          }}
        </For>
      </ol>
      <p aria-live="polite" class={cn("text-sm", bad() || props.job.status === "skipped" ? "sr-only" : props.job.status === "running" ? "text-primary" : "text-muted-foreground")}>
        {sentence()}
      </p>
    </div>
  );
}
