import type { ComponentProps, ParentProps } from "solid-js"
import { splitProps, Show } from "solid-js"
import { cn } from "cn"
import { Dialog as KobalteDialog } from "@kobalte/core/dialog"
import { X } from "lucide-solid"

export function Sheet(props: ComponentProps<typeof KobalteDialog>) {
  return <KobalteDialog data-slot="sheet" {...props} />
}

export function SheetTrigger(props: ComponentProps<typeof KobalteDialog.Trigger>) {
  return <KobalteDialog.Trigger data-slot="sheet-trigger" {...props} />
}

export function SheetClose(props: ComponentProps<typeof KobalteDialog.CloseButton>) {
  return <KobalteDialog.CloseButton data-slot="sheet-close" {...props} />
}

export function SheetPortal(props: ComponentProps<typeof KobalteDialog.Portal>) {
  return <KobalteDialog.Portal data-slot="sheet-portal" {...props} />
}

export function SheetOverlay(props: ComponentProps<typeof KobalteDialog.Overlay>) {
  const [local, rest] = splitProps(props, ["class"])

  return (
    <KobalteDialog.Overlay
      data-slot="sheet-overlay"
      class={cn(
        "fixed inset-0 z-50 bg-[var(--scrim)] duration-(--dur-base) supports-backdrop-filter:backdrop-blur-[2px] data-[expanded]:animate-in data-[expanded]:fade-in-0 data-[closed]:animate-out data-[closed]:fade-out-0",
        local.class
      )}
      {...rest}
    />
  )
}

export function SheetContent(
  props: ParentProps<
    ComponentProps<typeof KobalteDialog.Content> & {
      side?: "top" | "right" | "bottom" | "left"
      showCloseButton?: boolean
    }
  >
) {
  const [local, rest] = splitProps(props, ["class", "children", "side", "showCloseButton"])
  const side = local.side ?? "right"
  const showClose = local.showCloseButton !== false

  return (
    <SheetPortal>
      <SheetOverlay />
      <KobalteDialog.Content
        data-slot="sheet-content"
        data-side={side}
        class={cn(
          "fixed z-50 flex flex-col gap-4 bg-background p-6 shadow-lg transition ease-in-out data-[closed]:duration-300 data-[expanded]:duration-500",
          side === "right" && "inset-y-0 right-0 h-full w-3/4 border-l data-[closed]:slide-out-to-right data-[expanded]:slide-in-from-right sm:max-w-xl",
          side === "left" && "inset-y-0 left-0 h-full w-3/4 border-r data-[closed]:slide-out-to-left data-[expanded]:slide-in-from-left sm:max-w-sm",
          side === "top" && "inset-x-0 top-0 border-b data-[closed]:slide-out-to-top data-[expanded]:slide-in-from-top",
          side === "bottom" && "inset-x-0 bottom-0 border-t data-[closed]:slide-out-to-bottom data-[expanded]:slide-in-from-bottom",
          local.class
        )}
        {...rest}
      >
        {local.children}
        <Show when={showClose}>
          <KobalteDialog.CloseButton
            data-slot="sheet-close"
            class="absolute top-4 right-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:outline-hidden disabled:pointer-events-none"
          >
            <X class="size-4" />
            <span class="sr-only">Close</span>
          </KobalteDialog.CloseButton>
        </Show>
      </KobalteDialog.Content>
    </SheetPortal>
  )
}

export function SheetHeader(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"])
  return <div data-slot="sheet-header" class={cn("flex flex-col gap-1.5 text-center sm:text-left", local.class)} {...rest} />
}

export function SheetFooter(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"])
  return <div data-slot="sheet-footer" class={cn("mt-auto flex flex-col gap-2 sm:flex-row sm:justify-end", local.class)} {...rest} />
}

export function SheetTitle(props: ComponentProps<typeof KobalteDialog.Title>) {
  const [local, rest] = splitProps(props, ["class"])
  return <KobalteDialog.Title data-slot="sheet-title" class={cn("text-lg font-semibold text-foreground", local.class)} {...rest} />
}

export function SheetDescription(props: ComponentProps<typeof KobalteDialog.Description>) {
  const [local, rest] = splitProps(props, ["class"])
  return <KobalteDialog.Description data-slot="sheet-description" class={cn("text-sm text-muted-foreground", local.class)} {...rest} />
}
