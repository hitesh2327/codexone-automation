import { createSignal, createUniqueId, For } from "solid-js";
import { Check, Eye, EyeOff } from "lucide-solid";

import { Input } from "@/components/ui/input";
import { passwordChecks, passwordScore } from "@/lib/profile";
import { cn } from "@/lib/utils";

const LEVELS = ["Too short", "Weak", "Okay", "Good", "Strong"];
const COLORS = ["bg-border", "bg-destructive", "bg-wait", "bg-ok", "bg-ok"];

export function PasswordField(props: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  autocomplete?: string;
  autoComplete?: string;
  meter?: boolean;
  identity?: (string | null | undefined)[];
  disabled?: boolean;
  autoFocus?: boolean;
  error?: string | null;
  id?: string;
}) {
  const auto = createUniqueId();
  const fieldId = () => props.id ?? auto;
  const [show, setShow] = createSignal(false);
  const score = () => passwordScore(props.value, ...(props.identity ?? []));
  const checks = () => passwordChecks(props.value, ...(props.identity ?? []));

  return (
    <div class="grid gap-2">
      <label for={fieldId()} class="text-xs font-medium text-muted-foreground">
        {props.label}
      </label>
      <div class="relative">
        <Input
          id={fieldId()}
          type={show() ? "text" : "password"}
          value={props.value}
          onInput={(e) => props.onChange(e.currentTarget.value)}
          autocomplete={props.autocomplete ?? props.autoComplete ?? "new-password"}
          disabled={props.disabled}
          autofocus={props.autoFocus}
          aria-invalid={!!props.error || undefined}
          aria-describedby={props.meter ? `${fieldId()}-rules` : undefined}
          class="h-11 pr-11"
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show() ? "Hide password" : "Show password"}
          aria-pressed={show()}
          class="absolute top-1 right-1 grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {show() ? <EyeOff class="size-4" /> : <Eye class="size-4" />}
        </button>
      </div>

      {props.meter && (
        <div id={`${fieldId()}-rules`} class="grid gap-2">
          <div class="flex items-center gap-2" aria-live="polite">
            <div class="flex flex-1 gap-1" aria-hidden>
              <For each={[1, 2, 3, 4]}>
                {(n) => (
                  <span
                    class={cn(
                      "h-1 flex-1 rounded-full transition-colors",
                      score() >= n ? COLORS[score()] : "bg-border"
                    )}
                  />
                )}
              </For>
            </div>
            <span class="w-16 text-right text-xs text-muted-foreground">
              {props.value ? LEVELS[score()] : ""}
            </span>
          </div>
          <ul class="grid gap-1 text-xs">
            <For each={checks()}>
              {(c) => (
                <li
                  class={cn(
                    "flex items-center gap-1.5",
                    c.ok ? "text-ok" : "text-muted-foreground"
                  )}
                >
                  <Check
                    class={cn("size-3", c.ok ? "opacity-100" : "opacity-25")}
                    aria-hidden
                  />
                  {c.label}
                </li>
              )}
            </For>
          </ul>
        </div>
      )}
      {props.error && (
        <p role="alert" class="text-sm text-destructive">
          {props.error}
        </p>
      )}
    </div>
  );
}

export const passwordAcceptable = (
  pw: string,
  ...identity: (string | null | undefined)[]
) => passwordChecks(pw, ...identity).every((c) => c.ok);
