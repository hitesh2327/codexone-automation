import type { ComponentProps, ParentProps } from "solid-js"
import { splitProps } from "solid-js"
import { cn } from "cn"
import { Tooltip as KobalteTooltip } from "@kobalte/core/tooltip"

export function TooltipProvider(props: ParentProps) {
  return <>{props.children}</>
}

export function Tooltip(props: ComponentProps<typeof KobalteTooltip>) {
  return <KobalteTooltip data-slot="tooltip" {...props} />
}

export function TooltipTrigger(props: ComponentProps<typeof KobalteTooltip.Trigger>) {
  return <KobalteTooltip.Trigger data-slot="tooltip-trigger" {...props} />
}

export function TooltipContent(props: ComponentProps<typeof KobalteTooltip.Content>) {
  const [local, rest] = splitProps(props, ["class", "children"])

  return (
    <KobalteTooltip.Portal>
      <KobalteTooltip.Content
        data-slot="tooltip-content"
        class={cn(
          "z-50 inline-flex w-fit max-w-xs items-center gap-1.5 rounded-md border border-rule bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-[0_8px_24px_-8px_var(--float-shadow)] data-[expanded]:animate-in data-[expanded]:fade-in-0 data-[expanded]:zoom-in-95 data-[closed]:animate-out data-[closed]:fade-out-0 data-[closed]:zoom-out-95",
          local.class
        )}
        {...rest}
      >
        {local.children}
        <KobalteTooltip.Arrow class="fill-popover" />
      </KobalteTooltip.Content>
    </KobalteTooltip.Portal>
  )
}
