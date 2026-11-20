import type { JSX } from "solid-js";
import { A } from "@solidjs/router";
import { ExternalLink, RotateCcw, ScrollText } from "lucide-solid";

import { JobStatusBadge, PhaseTrack } from "@/components/phase-track";
import { Button } from "@/components/ui/button";
import { NARRATION_LABEL, POST_FORMAT_LABEL, elapsedSeconds, elapsedText, type GithubState, type Job } from "@/lib/generate-format";
import { safeHref } from "@/lib/utils";
import { formatIST } from "@/lib/posts";

const REASON_TITLE: Record<string, string> = {
  quota: "Gemini quota used up",
  fetch: "Topic search failed",
  rank: "Topic choice failed",
  write: "Writing failed",
  render: "Rendering failed",
  upload: "Upload failed",
  telegram: "Telegram previews failed",
  dispatch_rejected: "GitHub refused the request",
  dispatch_failed: "GitHub unreachable",
  not_started: "GitHub never started the run",
  timeout: "Timed out",
  duplicate: "Topic already covered",
  taken: "Slot already had a post",
  stale: "Slot too old",
  superseded: "Replaced by a newer run",
  plan_required: "No active plan",
  quota_reached: "Monthly limit reached",
};

function Fact(props: { label: string; children: JSX.Element }) {
  return (
    <div class="min-w-0">
      <dt class="label-mono">{props.label}</dt>
      <dd class="text-sm break-words">{props.children}</dd>
    </div>
  );
}

/** The live card for the running (or most recent) request: phases, elapsed time, run link, and what to do next. */
export function RunTracker(props: {
  job: Job;
  now: number;
  github: GithubState;
  onRetry: (job: Job) => void;
  showGithubRun?: boolean;
}) {
  const reviewId = () => props.job.post_ids[0];
  const failed = () => props.job.status === "failed" || props.job.status === "cancelled";
  const asOf = () => formatIST(props.github.as_of, false);

  return (
    <section aria-labelledby="tracker-title" class="grid gap-4 rounded-xl border border-rule bg-card p-4 sm:p-5">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="tracker-title" class="font-heading text-lg font-semibold">
          {props.job.active ? "Running now" : "Latest request"}
        </h2>
        <JobStatusBadge status={props.job.status} />
        <span class="ml-auto font-mono text-xs text-muted-foreground" title="Request id (also in the GitHub run name and the Logs)">
          #{props.job.id}
        </span>
      </div>

      <PhaseTrack job={props.job} />

      {props.job.status === "queued" && props.job.github_run_url && (
        <p class="text-xs text-muted-foreground">GitHub has the run but it is waiting its turn (another generate run may be ahead of it).</p>
      )}
      {props.job.active && !props.github.ok && (
        <p role="status" class="text-xs text-wait">
          GitHub status is temporarily unavailable. Showing the last known state (as of {asOf()} IST) and retrying.
        </p>
      )}

      {props.job.status === "succeeded" && (
        <div class="grid gap-1 border-l-[3px] border-ok bg-ok/[0.07] py-3 pr-3 pl-4">
          <p class="font-medium">{props.job.topic_title ?? "Post generated"}</p>
          <p class="text-sm text-muted-foreground">
            {props.job.topic_category ? `${props.job.topic_category} · ` : ""}Previews were sent to Telegram. Nothing is published until you approve.
          </p>
        </div>
      )}
      {(failed() || props.job.status === "skipped") && (
        <div class={`grid gap-1 border-l-[3px] py-3 pr-3 pl-4 text-sm ${failed() ? "border-bad bg-bad/10" : "border-rule bg-raised"}`}>
          <p class={failed() ? "font-medium text-bad" : "font-medium"}>
            {REASON_TITLE[props.job.failure_reason ?? ""] ?? (failed() ? "The run did not finish" : "Nothing was generated")}
          </p>
          {props.job.message && <p class="break-words text-muted-foreground">{props.job.message}</p>}
        </div>
      )}

      <dl class="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        <Fact label="Elapsed"><span class="tabular-nums">{elapsedText(elapsedSeconds(props.job, props.now))}</span></Fact>
        <Fact label="Slot">{props.job.slot_at ? `${formatIST(props.job.slot_at)} IST` : "Next free"}</Fact>
        <Fact label="Category">{props.job.topic_category ?? props.job.category ?? "Auto"}</Fact>
        <Fact label="Started by">{props.job.trigger === "scheduled" ? "Scheduler" : props.job.requested_by ?? "Dashboard"}</Fact>
        <Fact label="Narration">{NARRATION_LABEL[props.job.language] ?? "English"}</Fact>
        <Fact label="With the reel">{POST_FORMAT_LABEL[props.job.post_format] ?? "Carousel"}</Fact>
        {props.job.topic && <div class="col-span-2 sm:col-span-4"><Fact label="Your topic">{props.job.topic}</Fact></div>}
      </dl>

      <div class="flex flex-wrap items-center gap-2">
        {reviewId() && (
          <Button size="sm" class="touch:h-11">
            <A href={`/posts?post=${encodeURIComponent(reviewId()!)}`}>Review in Posts</A>
          </Button>
        )}
        {props.job.status === "succeeded" && !reviewId() && (
          <Button size="sm" variant="outline" class="touch:h-11">
            <A href="/posts">Open Posts</A>
          </Button>
        )}
        {failed() && props.job.trigger === "dashboard" && (
          <Button size="sm" variant="outline" class="touch:h-11" onClick={() => props.onRetry(props.job)}>
            <RotateCcw class="size-3.5 mr-1.5" />
            Retry
          </Button>
        )}
        {props.showGithubRun !== false && safeHref(props.job.github_run_url, true) ? (
          <Button size="sm" variant="ghost" class="touch:h-11">
            <a href={safeHref(props.job.github_run_url, true)} target="_blank" rel="noreferrer" class="flex items-center gap-1.5">
              <ExternalLink class="size-3.5" />
              Open GitHub run<span class="sr-only"> (opens in a new tab)</span>
            </a>
          </Button>
        ) : props.job.active ? (
          <span class="text-xs text-muted-foreground">Waiting for GitHub to create the run…</span>
        ) : null}
        {(failed() || props.job.status === "skipped") && (
          <Button size="sm" variant="ghost" class="touch:h-11">
            <A href={`/logs?q=${encodeURIComponent(props.job.id)}`} class="flex items-center gap-1.5">
              <ScrollText class="size-3.5" />Logs
            </A>
          </Button>
        )}
      </div>
    </section>
  );
}
