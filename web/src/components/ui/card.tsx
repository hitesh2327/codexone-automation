import type { ComponentProps } from "solid-js"
import { splitProps } from "solid-js"
import { cn } from "cn"

export function Card(props: ComponentProps<"div"> & { size?: "default" | "sm" }) {
  const [local, rest] = splitProps(props, ["class", "size"])
  return (
    <div
      data-slot="card"
      data-size={local.size ?? "default"}
      class={cn(
        "group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl border border-border bg-card py-(--card-spacing) text-sm text-card-foreground [--card-spacing:--spacing(6)] has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(4)] *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl",
        local.class
      )}
      {...rest}
    />
  )
}

export function CardHeader(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <div
      data-slot="card-header"
      class={cn(
        "group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-xl px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)",
        local.class
      )}
      {...rest}
    />
  )
}

export function CardTitle(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <div
      data-slot="card-title"
      class={cn(
        "font-heading text-base leading-normal font-medium group-data-[size=sm]/card:text-sm",
        local.class
      )}
      {...rest}
    />
  )
}

export function CardDescription(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <div
      data-slot="card-description"
      class={cn("text-sm text-muted-foreground", local.class)}
      {...rest}
    />
  )
}

export function CardAction(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <div
      data-slot="card-action"
      class={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        local.class
      )}
      {...rest}
    />
  )
}

export function CardContent(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <div
      data-slot="card-content"
      class={cn("px-(--card-spacing)", local.class)}
      {...rest}
    />
  )
}

export function CardFooter(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <div
      data-slot="card-footer"
      class={cn(
        "flex items-center px-(--card-spacing) [.border-t]:pt-(--card-spacing)",
        local.class
      )}
      {...rest}
    />
  )
}
