import { For } from "solid-js";
import { Monitor, Moon, Sun } from "lucide-solid";

import { Button } from "@/components/ui/button";
import { useTheme, type ThemePref } from "@/lib/theme";
import { cn } from "@/lib/utils";

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun; note: string }[] = [
  { value: "light", label: "Light", icon: Sun, note: "Always light. The default." },
  { value: "dark", label: "Dark", icon: Moon, note: "Always dark." },
  { value: "system", label: "System", icon: Monitor, note: "Follows your device, and changes when it does." },
];

/** Light / Dark / System as a segmented control (Profile > Appearance). */
export function ThemeSwitch() {
  const { pref, resolved, setPref } = useTheme();
  const current = () => OPTIONS.find((o) => o.value === pref())!;

  return (
    <div class="grid gap-3">
      <div role="radiogroup" aria-label="Theme" class="inline-flex w-fit rounded-xl bg-raised p-1 ring-1 ring-border">
        <For each={OPTIONS}>
          {(o) => {
            const on = () => o.value === pref();
            return (
              <button
                type="button"
                role="radio"
                aria-checked={on()}
                onClick={() => setPref(o.value)}
                class={cn(
                  "inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors duration-(--dur-fast)",
                  on() ? "bg-background text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <o.icon class="size-4" aria-hidden />
                {o.label}
              </button>
            );
          }}
        </For>
      </div>
      <p class="text-sm text-muted-foreground">
        {current().note}{pref() === "system" && ` Right now that's ${resolved()}.`} Saved in this browser.
      </p>
    </div>
  );
}

/** One-click switch between light and dark, for the sidebar. Picking here leaves System if it was on. */
export function ThemeToggle(props: { class?: string; className?: string }) {
  const { resolved, setPref } = useTheme();
  const next = () => (resolved() === "dark" ? "light" : "dark");

  return (
    <Button
      variant="ghost"
      size="icon"
      class={props.class || props.className}
      onClick={() => setPref(next())}
      aria-label={`Switch to ${next()} theme`}
      title={`Switch to ${next()} theme`}
    >
      {resolved() === "dark" ? <Sun class="size-4" /> : <Moon class="size-4" />}
    </Button>
  );
}
