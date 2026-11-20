import { For } from "solid-js";
import { cn } from "@/lib/utils";
import { STAGES, type Stage, type Tone } from "@/lib/stage";

const FILL: Record<Tone, string> = {
  wait: "bg-wait",
  go: "bg-go",
  ok: "bg-ok",
  bad: "bg-bad",
  idle: "bg-muted-foreground/50",
};

const TEXT: Record<Tone, string> = {
  wait: "text-wait",
  go: "text-go",
  ok: "text-ok",
  bad: "text-bad",
  idle: "text-muted-foreground",
};

/**
 * A four-segment rail (Approval → Scheduled → Publishing → Live): reached segments fill in the stage's
 * colour, the current one is full height, the rest are hairlines. Off-path states (rejected, expired,
 * regenerating) show an empty rail. Then the stage name and one line of "what happens next".
 */
export function ProgressTrack(props: { stage: Stage; compact?: boolean }) {
  return (
    <div class="grid min-w-0 gap-1.5" role="group" aria-label={`${props.stage.title}. ${props.stage.note}`}>
      <ol class="flex h-1.5 items-center gap-[3px]" aria-hidden>
        <For each={STAGES}>
          {(name, i) => {
            const reached = () => props.stage.step >= 0 && i() <= props.stage.step;
            const current = () => i() === props.stage.step;
            return (
              <li
                title={name}
                class={cn(
                  "w-5 rounded-[1px] transition-[height,background-color] duration-(--dur-base)",
                  current() ? "h-1.5" : "h-[3px]",
                  reached() ? FILL[props.stage.tone] : "bg-border",
                  reached() && !current() && props.stage.tone !== "bad" && "opacity-55"
                )}
              />
            );
          }}
        </For>
      </ol>
      <div class="grid gap-0.5">
        <p class={cn("text-[13px] leading-tight font-medium", TEXT[props.stage.tone])}>{props.stage.title}</p>
        {!props.compact && <p class="text-xs leading-snug text-muted-foreground">{props.stage.note}</p>}
      </div>
    </div>
  );
}
