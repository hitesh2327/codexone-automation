import type { ComponentProps } from "solid-js"
import { splitProps } from "solid-js"
import { cn } from "cn"

export function Skeleton(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"])

  return (
    <div
      data-slot="skeleton"
      class={cn("skeleton-sweep rounded-md", local.class)}
      {...rest}
    />
  )
}
