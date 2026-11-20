import type { ComponentProps, ParentProps } from "solid-js"
import { splitProps, Show } from "solid-js"
import { cn } from "cn"
import { Dialog as KobalteDialog } from "@kobalte/core/dialog"
import { Button } from "@/components/ui/button"
import { X } from "lucide-solid"

export function Dialog(props: ComponentProps<typeof KobalteDialog>) {
  return <KobalteDialog data-slot="dialog" {...props} />
}

export function DialogTrigger(props: ComponentProps<typeof KobalteDialog.Trigger>) {
  return <KobalteDialog.Trigger data-slot="dialog-trigger" {...props} />
}

export function DialogPortal(props: ComponentProps<typeof KobalteDialog.Portal>) {
  return <KobalteDialog.Portal data-slot="dialog-portal" {...props} />
}

export function DialogClose(props: ComponentProps<typeof KobalteDialog.CloseButton>) {
  return <KobalteDialog.CloseButton data-slot="dialog-close" {...props} />
}

export function DialogOverlay(props: ComponentProps<typeof KobalteDialog.Overlay>) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <KobalteDialog.Overlay
      data-slot="dialog-overlay"
      class={cn(
        "fixed inset-0 isolate z-50 bg-[var(--scrim)] duration-(--dur-base) supports-backdrop-filter:backdrop-blur-[2px] data-[expanded]:animate-in data-[expanded]:fade-in-0 data-[closed]:animate-out data-[closed]:fade-out-0",
        local.class
      )}
      {...rest}
    />
  )
}

export function DialogContent(
  props: ParentProps<ComponentProps<typeof KobalteDialog.Content> & { showCloseButton?: boolean }>
) {
  const [local, rest] = splitProps(props, ["class", "children", "showCloseButton"])
  const showClose = local.showCloseButton !== false

  return (
    <DialogPortal>
      <DialogOverlay />
      <KobalteDialog.Content
        data-slot="dialog-content"
        class={cn(
          "fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-6 rounded-xl border border-rule bg-popover p-6 text-sm text-popover-foreground shadow-[0_24px_64px_-16px_var(--float-shadow)] duration-(--dur-base) outline-none sm:max-w-md before:pointer-events-none before:absolute before:top-0 before:left-6 before:h-[3px] before:w-10 before:bg-signal data-[expanded]:animate-in data-[expanded]:fade-in-0 data-[expanded]:zoom-in-95 data-[closed]:animate-out data-[closed]:fade-out-0 data-[closed]:zoom-out-95",
          local.class
        )}
        {...rest}
      >
        {local.children}
        <Show when={showClose}>
          <KobalteDialog.CloseButton
            data-slot="dialog-close"
            class="absolute top-3.5 right-3.5 z-10 inline-flex size-8 items-center justify-center rounded-md border border-transparent text-muted-foreground hover:bg-raised hover:text-foreground"
          >
            <X class="size-4" />
            <span class="sr-only">Close</span>
          </KobalteDialog.CloseButton>
        </Show>
      </KobalteDialog.Content>
    </DialogPortal>
  )
}

export function DialogHeader(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"])
  return <div data-slot="dialog-header" class={cn("flex flex-col gap-2", local.class)} {...rest} />
}

export function DialogFooter(
  props: ParentProps<ComponentProps<"div"> & { showCloseButton?: boolean }>
) {
  const [local, rest] = splitProps(props, ["class", "children", "showCloseButton"])
  return (
    <div
      data-slot="dialog-footer"
      class={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", local.class)}
      {...rest}
    >
      {local.children}
      <Show when={local.showCloseButton}>
        <KobalteDialog.CloseButton as={Button} variant="outline">
          Close
        </KobalteDialog.CloseButton>
      </Show>
    </div>
  )
}

export function DialogTitle(props: ComponentProps<typeof KobalteDialog.Title>) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <KobalteDialog.Title
      data-slot="dialog-title"
      class={cn("font-heading text-lg leading-tight font-semibold tracking-tight", local.class)}
      {...rest}
    />
  )
}

export function DialogDescription(props: ComponentProps<typeof KobalteDialog.Description>) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <KobalteDialog.Description
      data-slot="dialog-description"
      class={cn("text-sm text-muted-foreground", local.class)}
      {...rest}
    />
  )
}
