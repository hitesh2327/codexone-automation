import type { ComponentProps } from "solid-js"
import { splitProps } from "solid-js"
import { cn } from "cn"

export function Table(props: ComponentProps<"table">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <div data-slot="table-container" class="relative w-full overflow-x-auto">
      <table data-slot="table" class={cn("w-full caption-bottom text-sm", local.class)} {...rest} />
    </div>
  )
}

export function TableHeader(props: ComponentProps<"thead">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <thead
      data-slot="table-header"
      class={cn("[&_tr]:border-b [&_tr]:border-rule [&_tr]:hover:bg-transparent", local.class)}
      {...rest}
    />
  )
}

export function TableBody(props: ComponentProps<"tbody">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <tbody data-slot="table-body" class={cn("[&_tr:last-child]:border-0", local.class)} {...rest} />
  )
}

export function TableFooter(props: ComponentProps<"tfoot">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <tfoot
      data-slot="table-footer"
      class={cn("border-t bg-muted/50 font-medium [&>tr]:last:border-b-0", local.class)}
      {...rest}
    />
  )
}

export function TableRow(props: ComponentProps<"tr">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <tr
      data-slot="table-row"
      class={cn(
        "border-b border-rule transition-colors hover:bg-raised/50 data-[state=selected]:bg-selected",
        local.class
      )}
      {...rest}
    />
  )
}

export function TableHead(props: ComponentProps<"th">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <th
      data-slot="table-head"
      class={cn(
        "h-10 px-3 text-left align-middle font-medium text-muted-foreground whitespace-nowrap [&:has([role=checkbox])]:pr-0",
        local.class
      )}
      {...rest}
    />
  )
}

export function TableCell(props: ComponentProps<"td">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <td
      data-slot="table-cell"
      class={cn("p-3 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0", local.class)}
      {...rest}
    />
  )
}

export function TableCaption(props: ComponentProps<"caption">) {
  const [local, rest] = splitProps(props, ["class"])
  return (
    <caption data-slot="table-caption" class={cn("mt-4 text-sm text-muted-foreground", local.class)} {...rest} />
  )
}
