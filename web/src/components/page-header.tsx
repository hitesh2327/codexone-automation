import type { JSX } from "solid-js";

import { cn } from "@/lib/utils";

/**
 * The shared page header (docs/design/design-system.md "Page header"): a mono eyebrow with the page's
 * index from the sidebar, a large heading, one line of purpose, actions on the right, and a hairline
 * that the amber rule signs from the left. Pages add their own content below; this only sets the masthead.
 */
export function PageHeader(props: {
  index?: string;
  eyebrow?: JSX.Element;
  title: JSX.Element;
  lead?: JSX.Element;
  meta?: JSX.Element;
  actions?: JSX.Element;
  className?: string;
}) {
  return (
    // flex-wrap, not a 2-column grid: when the actions are wide (Dashboard's segmented controls) they drop below the
    // title instead of squeezing it to one word per line.
    <header class={cn("relative flex flex-wrap items-end gap-x-6 gap-y-3 border-b border-border pb-5", props.className)}>
      <div class="min-w-0 flex-[1_1_15rem]">
        {(props.index || props.eyebrow) && (
          <p class="label-mono mb-2.5 flex items-center gap-2">
            {props.index && <span class="text-signal tabular-nums">{props.index}</span>}
            {props.index && props.eyebrow && <span aria-hidden class="h-px w-4 bg-rule" />}
            {props.eyebrow}
          </p>
        )}
        <h1 class="font-heading text-[1.875rem] leading-[1.05] font-semibold tracking-tight sm:text-[2.375rem]">{props.title}</h1>
        {props.lead && <p class="mt-2 max-w-prose text-sm text-muted-foreground">{props.lead}</p>}
      </div>
      {(props.meta || props.actions) && (
        <div class="flex max-w-full flex-wrap items-center gap-x-3 gap-y-2">
          {props.meta}
          {props.actions}
        </div>
      )}
      <span aria-hidden class="amber-rule absolute -bottom-px left-0" />
    </header>
  );
}
