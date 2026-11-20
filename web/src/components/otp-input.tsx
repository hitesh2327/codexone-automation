import { For } from "solid-js";

import { cn } from "@/lib/utils";

/**
 * Six boxes for the emailed code. Type, paste the whole thing, or use backspace/arrow keys.
 * One-time-code autofill (iOS/Android keyboards) works because the first box declares it.
 */
export function OtpInput(props: {
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  label?: string;
}) {
  const refs: (HTMLInputElement | null)[] = [];
  const digits = () => Array.from({ length: 6 }, (_, i) => props.value[i] ?? "");

  function commit(next: string, focusAt: number) {
    const clean = next.replace(/\D/g, "").slice(0, 6);
    props.onChange(clean);
    refs[Math.min(focusAt, 5)]?.focus();
    if (clean.length === 6) props.onComplete?.(clean);
  }

  const label = () => props.label ?? "6-digit code";

  return (
    <div role="group" aria-label={label()} class="flex gap-2 sm:gap-2.5">
      <For each={digits()}>
        {(d, i) => (
          <input
            ref={(el) => {
              refs[i()] = el;
            }}
            value={d}
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={1}
            autocomplete={i() === 0 ? "one-time-code" : "off"}
            autofocus={props.autoFocus && i() === 0}
            disabled={props.disabled}
            aria-label={`${label()}, digit ${i() + 1}`}
            aria-invalid={props.invalid || undefined}
            onFocus={(e) => e.currentTarget.select()}
            onInput={(e) => {
              const v = e.currentTarget.value.replace(/\D/g, "");
              if (!v) return;
              const next = (props.value.slice(0, i()) + v + props.value.slice(i() + 1)).slice(0, 6);
              commit(next, i() + v.length);
            }}
            onPaste={(e) => {
              e.preventDefault();
              const pasted = e.clipboardData?.getData("text").replace(/\D/g, "");
              if (pasted) commit(pasted, pasted.length);
            }}
            onKeyDown={(e) => {
              if (e.key === "Backspace") {
                e.preventDefault();
                if (d) commit(props.value.slice(0, i()) + props.value.slice(i() + 1), i());
                else if (i() > 0) commit(props.value.slice(0, i() - 1) + props.value.slice(i()), i() - 1);
              } else if (e.key === "ArrowLeft" && i() > 0) refs[i() - 1]?.focus();
              else if (e.key === "ArrowRight" && i() < 5) refs[i() + 1]?.focus();
            }}
            class={cn(
              "h-14 w-full min-w-0 border-0 border-b-2 bg-transparent text-center font-mono text-2xl font-semibold tabular-nums outline-none transition-colors",
              "border-input focus:border-[var(--brand-accent)] focus:bg-[color-mix(in_srgb,var(--brand-accent)_8%,transparent)]",
              d && "border-foreground/60",
              props.invalid && "border-destructive text-destructive",
              "disabled:opacity-50"
            )}
          />
        )}
      </For>
    </div>
  );
}
