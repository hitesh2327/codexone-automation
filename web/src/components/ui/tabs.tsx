import type { ComponentProps } from "solid-js"
import { splitProps } from "solid-js"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Tabs as KobalteTabs } from "@kobalte/core/tabs"

export function Tabs(props: ComponentProps<typeof KobalteTabs>) {
  const [local, rest] = splitProps(props, ["class", "orientation"])

  return (
    <KobalteTabs
      data-slot="tabs"
      orientation={local.orientation ?? "horizontal"}
      class={cn("group/tabs flex gap-2 data-[orientation=horizontal]:flex-col", local.class)}
      {...rest}
    />
  )
}

const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit items-center justify-center text-muted-foreground group-data-[orientation=horizontal]/tabs:h-10 group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col data-[variant=line]:rounded-none",
  {
    variants: {
      variant: {
        default: "gap-1 border-b border-border group-data-[orientation=vertical]/tabs:border-b-0 group-data-[orientation=vertical]/tabs:border-l",
        line: "gap-1 bg-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export function TabsList(
  props: ComponentProps<typeof KobalteTabs.List> & VariantProps<typeof tabsListVariants>
) {
  const [local, rest] = splitProps(props, ["class", "variant"])

  return (
    <KobalteTabs.List
      data-slot="tabs-list"
      data-variant={local.variant ?? "default"}
      class={cn(tabsListVariants({ variant: local.variant }), local.class)}
      {...rest}
    />
  )
}

export function TabsTrigger(props: ComponentProps<typeof KobalteTabs.Trigger>) {
  const [local, rest] = splitProps(props, ["class"])

  return (
    <KobalteTabs.Trigger
      data-slot="tabs-trigger"
      class={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 data-[selected]:bg-background data-[selected]:text-foreground data-[selected]:shadow-sm",
        local.class
      )}
      {...rest}
    />
  )
}

export function TabsContent(props: ComponentProps<typeof KobalteTabs.Content>) {
  const [local, rest] = splitProps(props, ["class"])

  return (
    <KobalteTabs.Content
      data-slot="tabs-content"
      class={cn("flex-1 outline-none", local.class)}
      {...rest}
    />
  )
}
