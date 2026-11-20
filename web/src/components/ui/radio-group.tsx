import type { ComponentProps } from "solid-js"
import { splitProps } from "solid-js"
import { cn } from "cn"
import { RadioGroup as KobalteRadioGroup } from "@kobalte/core/radio-group"

export function RadioGroup(props: ComponentProps<typeof KobalteRadioGroup>) {
  const [local, rest] = splitProps(props, ["class"])

  return (
    <KobalteRadioGroup
      data-slot="radio-group"
      class={cn("grid w-full gap-3", local.class)}
      {...rest}
    />
  )
}

export function RadioGroupItem(props: ComponentProps<typeof KobalteRadioGroup.Item>) {
  const [local, rest] = splitProps(props, ["class"])

  return (
    <KobalteRadioGroup.Item
      data-slot="radio-group-item"
      class={cn("group/radio-group-item peer relative flex aspect-square size-4 shrink-0 items-center justify-center rounded-full border border-input transition-[background-color,border-color] duration-(--dur-fast) hover:border-[color-mix(in_srgb,var(--brand-text)_50%,var(--brand-bg))] data-[checked]:border-primary data-[checked]:bg-primary data-[checked]:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50", local.class)}
      {...rest}
    >
      <KobalteRadioGroup.ItemInput class="sr-only" />
      <KobalteRadioGroup.ItemControl class="size-full rounded-full" />
      <KobalteRadioGroup.ItemIndicator class="flex size-4 items-center justify-center">
        <span class="size-2 rounded-full bg-primary-foreground" />
      </KobalteRadioGroup.ItemIndicator>
    </KobalteRadioGroup.Item>
  )
}
