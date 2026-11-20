import type { ComponentProps, ParentProps } from "solid-js"
import { splitProps } from "solid-js"
import { cn } from "cn"
import { Select as KobalteSelect } from "@kobalte/core/select"
import { ChevronDown, Check } from "lucide-solid"

export function Select<T = any>(props: ComponentProps<typeof KobalteSelect<T>>) {
  return <KobalteSelect data-slot="select" {...props} />
}

export function SelectValue<T>(props: ComponentProps<typeof KobalteSelect.Value<T>>) {
  return <KobalteSelect.Value data-slot="select-value" {...props} />
}

export function SelectTrigger(
  props: ParentProps<
    ComponentProps<typeof KobalteSelect.Trigger> & {
      size?: "sm" | "default"
    }
  >
) {
  const [local, rest] = splitProps(props, ["class", "size", "children"])
  const size = local.size ?? "default"

  return (
    <KobalteSelect.Trigger
      data-slot="select-trigger"
      data-size={size}
      class={cn(
        "group/select flex w-fit items-center justify-between gap-1.5 rounded-md py-2 pr-2 pl-3 text-sm whitespace-nowrap data-[placeholder]:text-muted-foreground data-[size=default]:h-9 data-[size=sm]:h-8 touch:data-[size=default]:h-10 touch:data-[size=sm]:h-10 data-[expanded]:border-primary border border-input bg-[color-mix(in_srgb,var(--brand-text)_3%,transparent)] shadow-none transition-[color,border-color,box-shadow,background-color] duration-(--dur-fast) outline-none placeholder:text-muted-foreground hover:border-[color-mix(in_srgb,var(--brand-text)_50%,var(--brand-bg))] focus-visible:border-primary focus-visible:bg-transparent focus-visible:ring-3 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        local.class
      )}
      {...rest}
    >
      {local.children}
      <KobalteSelect.Icon>
        <ChevronDown class="pointer-events-none size-4 text-muted-foreground transition-transform duration-(--dur-base) group-data-[expanded]/select:rotate-180" />
      </KobalteSelect.Icon>
    </KobalteSelect.Trigger>
  )
}

export function SelectContent(props: ComponentProps<typeof KobalteSelect.Content>) {
  const [local, rest] = splitProps(props, ["class"])

  return (
    <KobalteSelect.Portal>
      <KobalteSelect.Content
        data-slot="select-content"
        class={cn(
          "relative z-50 max-h-96 min-w-[8rem] overflow-hidden rounded-md border border-rule bg-popover text-popover-foreground shadow-md data-[expanded]:animate-in data-[expanded]:fade-in-0 data-[expanded]:zoom-in-95 data-[closed]:animate-out data-[closed]:fade-out-0 data-[closed]:zoom-out-95",
          local.class
        )}
        {...rest}
      >
        <KobalteSelect.Listbox class="p-1" />
      </KobalteSelect.Content>
    </KobalteSelect.Portal>
  )
}

export function SelectItem(props: ParentProps<ComponentProps<typeof KobalteSelect.Item>>) {
  const [local, rest] = splitProps(props, ["class", "children"])

  return (
    <KobalteSelect.Item
      data-slot="select-item"
      class={cn(
        "relative flex w-full cursor-default items-center rounded-sm py-1.5 pr-8 pl-2 text-sm outline-none select-none data-[disabled]:pointer-events-none data-[highlighted]:bg-raised data-[highlighted]:text-foreground data-[disabled]:opacity-50",
        local.class
      )}
      {...rest}
    >
      <KobalteSelect.ItemLabel>{local.children}</KobalteSelect.ItemLabel>
      <KobalteSelect.ItemIndicator class="absolute right-2 flex size-3.5 items-center justify-center">
        <Check class="size-4" />
      </KobalteSelect.ItemIndicator>
    </KobalteSelect.Item>
  )
}
