import { Toaster as Sonner, type ToasterProps } from "solid-sonner"
import { useTheme } from "@/lib/theme"
import { CheckCircle2, Info, AlertTriangle, AlertOctagon, Loader2 } from "lucide-solid"

export { toast } from "solid-sonner"

export function Toaster(props: ToasterProps) {
  const { resolved } = useTheme()

  return (
    <Sonner
      theme={resolved()} // follows Light / Dark / System reactive signal
      class="toaster group"
      icons={{
        success: <CheckCircle2 class="size-4" />,
        info: <Info class="size-4" />,
        warning: <AlertTriangle class="size-4" />,
        error: <AlertOctagon class="size-4" />,
        loading: <Loader2 class="size-4 animate-spin" />,
      }}
      style={{
        "--normal-bg": "var(--popover)",
        "--normal-text": "var(--popover-foreground)",
        "--normal-border": "var(--border)",
        "--border-radius": "var(--radius)",
      }}
      toastOptions={{
        classes: {
          toast: "cn-toast",
        },
      }}
      {...props}
    />
  )
}
