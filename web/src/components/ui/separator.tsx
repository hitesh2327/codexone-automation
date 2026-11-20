import type { ComponentProps } from "solid-js"
import { splitProps } from "solid-js"
import { cn } from "cn"
import { Separator as KobalteSeparator } from "@kobalte/core/separator"

export function Separator(props: ComponentProps<typeof KobalteSeparator>) {
  const [local, rest] = splitProps(props, ["class", "orientation"])

  return (
    <KobalteSeparator
      data-slot="separator"
      orientation={local.orientation ?? "horizontal"}
      class={cn(
        "shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch",
        local.class
      )}
      {...rest}
    />
  )
}
