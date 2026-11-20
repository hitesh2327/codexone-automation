import type { ComponentProps } from "solid-js"
import { splitProps } from "solid-js"
import { cn } from "cn"
import { Checkbox as KobalteCheckbox } from "@kobalte/core/checkbox"
import { Check } from "lucide-solid"

export function Checkbox(props: ComponentProps<typeof KobalteCheckbox>) {
  const [local, rest] = splitProps(props, ["class"])

  return (
    <KobalteCheckbox
      data-slot="checkbox"
      class={cn("peer relative flex items-center justify-center", local.class)}
      {...rest}
    >
      <KobalteCheckbox.Input class="sr-only" />
      <KobalteCheckbox.Control class="flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input bg-transparent transition-[background-color,border-color] duration-(--dur-fast) hover:border-[color-mix(in_srgb,var(--brand-text)_50%,var(--brand-bg))] data-[checked]:border-primary data-[checked]:bg-primary data-[checked]:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">
        <KobalteCheckbox.Indicator class="grid place-content-center text-current [&>svg]:size-3.5">
          <Check class="size-3.5" />
        </KobalteCheckbox.Indicator>
      </KobalteCheckbox.Control>
    </KobalteCheckbox>
  )
}
