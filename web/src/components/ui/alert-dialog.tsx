import type { ComponentProps, ParentProps } from "solid-js"
import { splitProps } from "solid-js"
import { cn } from "cn"
import { AlertDialog as KobalteAlertDialog } from "@kobalte/core/alert-dialog"

export function AlertDialog(props: ComponentProps<typeof KobalteAlertDialog>) {
  return <KobalteAlertDialog data-slot="alert-dialog" {...props} />
}

export function AlertDialogTrigger(props: ComponentProps<typeof KobalteAlertDialog.Trigger>) {
  return <KobalteAlertDialog.Trigger data-slot="alert-dialog-trigger" {...props} />
}

export function AlertDialogPortal(props: ComponentProps<typeof KobalteAlertDialog.Portal>) {
  return <KobalteAlertDialog.Portal data-slot="alert-dialog-portal" {...props} />
}

export function AlertDialogOverlay(props: ComponentProps<typeof KobalteAlertDialog.Overlay>) {
  const [local, rest] = splitProps(props, ["class"])

  return (
    <KobalteAlertDialog.Overlay
      data-slot="alert-dialog-overlay"
      class={cn(
        "fixed inset-0 z-50 bg-[var(--scrim)] duration-(--dur-base) supports-backdrop-filter:backdrop-blur-[2px] data-[expanded]:animate-in data-[expanded]:fade-in-0 data-[closed]:animate-out data-[closed]:fade-out-0",
        local.class
      )}
      {...rest}
    />
  )
}

export function AlertDialogContent(
  props: ParentProps<
    ComponentProps<typeof KobalteAlertDialog.Content> & {
      size?: "default" | "sm"
    }
  >
) {
  const [local, rest] = splitProps(props, ["class", "size", "children"])
  const size = local.size ?? "default"

  return (
    <AlertDialogPortal>
      <AlertDialogOverlay />
      <KobalteAlertDialog.Content
        data-slot="alert-dialog-content"
        data-size={size}
        class={cn(
          "group/alert-dialog-content fixed top-1/2 left-1/2 z-50 grid w-full -translate-x-1/2 -translate-y-1/2 gap-6 rounded-xl border border-rule bg-popover p-6 text-popover-foreground shadow-[0_24px_64px_-16px_var(--float-shadow)] duration-(--dur-base) outline-none before:pointer-events-none before:absolute before:top-0 before:left-6 before:h-[3px] before:w-10 before:bg-signal data-[size=default]:max-w-[calc(100%-2rem)] data-[size=sm]:max-w-xs data-[size=default]:sm:max-w-lg data-[expanded]:animate-in data-[expanded]:fade-in-0 data-[expanded]:zoom-in-95 data-[closed]:animate-out data-[closed]:fade-out-0 data-[closed]:zoom-out-95",
          local.class
        )}
        {...rest}
      >
        {local.children}
      </KobalteAlertDialog.Content>
    </AlertDialogPortal>
  )
}

export function AlertDialogHeader(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"])
  return <div data-slot="alert-dialog-header" class={cn("flex flex-col gap-2 text-center sm:text-left", local.class)} {...rest} />
}

export function AlertDialogFooter(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"])
  return <div data-slot="alert-dialog-footer" class={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", local.class)} {...rest} />
}

export function AlertDialogTitle(props: ComponentProps<typeof KobalteAlertDialog.Title>) {
  const [local, rest] = splitProps(props, ["class"])
  return <KobalteAlertDialog.Title data-slot="alert-dialog-title" class={cn("font-heading text-lg font-semibold tracking-tight", local.class)} {...rest} />
}

export function AlertDialogDescription(props: ComponentProps<typeof KobalteAlertDialog.Description>) {
  const [local, rest] = splitProps(props, ["class"])
  return <KobalteAlertDialog.Description data-slot="alert-dialog-description" class={cn("text-sm text-muted-foreground", local.class)} {...rest} />
}

import { buttonVariants } from "@/components/ui/button"

export function AlertDialogAction(props: ComponentProps<typeof KobalteAlertDialog.CloseButton>) {
  const [local, rest] = splitProps(props, ["class"])
  return <KobalteAlertDialog.CloseButton as="button" class={cn(buttonVariants({ variant: "default" }), local.class)} {...rest} />
}

export function AlertDialogCancel(props: ComponentProps<typeof KobalteAlertDialog.CloseButton>) {
  const [local, rest] = splitProps(props, ["class"])
  return <KobalteAlertDialog.CloseButton as="button" class={cn(buttonVariants({ variant: "outline" }), local.class)} {...rest} />
}
