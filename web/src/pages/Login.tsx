import { createEffect, createSignal, For, Show } from "solid-js";
import { A, useLocation, useNavigate, useSearchParams } from "@solidjs/router";
import { AlertCircle, ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-solid";

import { AuthStage, Label2 } from "@/components/auth-stage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiError, googleLoginUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { slotName, type Brand } from "@/lib/brand";
import { cn } from "@/lib/utils";

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_cancelled: "Google sign-in was cancelled. You can try again or sign in with your password.",
  no_verified_email: "Your Google account doesn't have a verified email address.",
  not_allowed: "That Google account isn't allowed to sign in.",
  signups_paused: "New signups are temporarily paused for maintenance. Please try again shortly.",
  disabled: "Your account has been disabled. Contact the account owner.",
};

function googleErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return GOOGLE_ERROR_MESSAGES[code] ?? null;
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden class="size-4 mr-2">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.55 10.55 0 0 0 12 1 11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
    </svg>
  );
}

const STEPS = ["Trends", "Drafts", "You approve", "Publish"];

/** How Mintly works, as a row of steps; the human step is the one in mint. */
function Pipeline() {
  return (
    <ol class="mt-10 flex flex-wrap items-center gap-1.5 font-mono text-xs" aria-label="How Mintly works">
      <For each={STEPS}>
        {(step, i) => (
          <li class="flex items-center gap-2">
            <span
              class={cn(
                "rounded-full border px-3 py-1.5",
                i() === 2
                  ? "border-[var(--mint)] bg-[color-mix(in_srgb,var(--mint)_12%,transparent)] text-[var(--mint)]"
                  : "border-border text-foreground/80"
              )}
            >
              {step}
            </span>
            {i() < STEPS.length - 1 && <span aria-hidden class="h-px w-3 bg-border" />}
          </li>
        )}
      </For>
    </ol>
  );
}

/** The daily slots from the brand config, set like a menu: name, a dotted leader, the time. */
function Slots(props: { times: string[] }) {
  if (!props.times.length) return null;
  const names = () => props.times.map(slotName);
  return (
    <ul class="mt-8 grid max-w-sm gap-3 font-mono text-sm motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300" aria-label="Daily posting slots">
      <For each={props.times}>
        {(time, i) => {
          const same = () => names().filter((n) => n === names()[i()]).length > 1;
          const name = () =>
            same()
              ? `${names()[i()]} ${names().slice(0, i() + 1).filter((n) => n === names()[i()]).length}`
              : names()[i()];
          return (
            <li class="flex items-baseline gap-3">
              <span class="text-foreground/80">{name()}</span>
              <span aria-hidden class="flex-1 translate-y-[-3px] border-b border-dotted border-foreground/25" />
              <span class="tabular-nums text-signal">{time} IST</span>
            </li>
          );
        }}
      </For>
    </ul>
  );
}

export default function Login(props: { brand: Brand | null }) {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [username, setUsername] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [showPassword, setShowPassword] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const errorParam = () => (Array.isArray(params.error) ? params.error[0] : params.error) || null;
  const [error, setError] = createSignal<string | null>(googleErrorMessage(errorParam()));
  const notice = () => (location.state as { notice?: string } | null)?.notice ?? null;
  const [googleEnabled, setGoogleEnabled] = createSignal(false);
  const [providers, setProviders] = createSignal<"loading" | "ready" | "offline">("loading");
  const [attempt, setAttempt] = createSignal(0);
  const [missing, setMissing] = createSignal<{ username: boolean; password: boolean }>({ username: false, password: false });
  let userRef: HTMLInputElement | undefined;
  let passRef: HTMLInputElement | undefined;

  const from = () => (location.state as { from?: string } | null)?.from ?? "/";

  createEffect(() => {
    attempt();
    let cancelled = false;
    setProviders("loading");
    (async () => {
      for (let i = 0; i < 4; i++) {
        try {
          const p = await api<{ google: boolean }>("/api/auth/providers");
          if (!cancelled) {
            setGoogleEnabled(p.google);
            setProviders("ready");
          }
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 700 * (i + 1)));
          if (cancelled) return;
        }
      }
      if (!cancelled) setProviders("offline");
    })();
    return () => {
      cancelled = true;
    };
  });

  createEffect(() => {
    if (user()) navigate(from(), { replace: true });
  });

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault();
    const u = username().trim();
    const p = password();
    const miss = { username: !u, password: !p };
    setMissing(miss);
    if (miss.username || miss.password) {
      setError(null);
      (miss.username ? userRef : passRef)?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(u, p);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign-in failed. Please try again.");
      setPassword("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthStage
      handle={props.brand?.handle}
      aside={
        <>
          <p class="font-mono text-xs uppercase tracking-[0.2em] text-[var(--mint)]">Content on autopilot</p>
          <h1 class="mt-5 max-w-lg font-heading text-[3.4rem] leading-[1.02] font-semibold tracking-tight">
            Fresh posts,
            <br />
            <span class="relative inline-block">
              minted daily.
              <span aria-hidden class="absolute -bottom-1 left-0 h-[5px] w-full rounded-full bg-[var(--mint)]" />
            </span>
          </h1>
          <p class="mt-6 max-w-md text-base leading-relaxed text-muted-foreground">
            Mintly spots what's trending, drafts reels and carousels, and sends each one to you on Telegram.
            Nothing goes live until you approve it.
          </p>
          <Pipeline />
          <Slots times={props.brand?.post_times_ist ?? []} />
        </>
      }
    >
      <h2 class="font-heading text-3xl font-semibold tracking-tight">Welcome back</h2>
      <p class="mt-2 text-sm text-muted-foreground">Sign in to Mintly with your username or email.</p>

      {notice() && <p role="status" class="mt-6 border-l-[3px] border-ok bg-ok/10 px-3 py-2 text-sm text-ok">{notice()}</p>}
      {error() && (
        <p role="alert" class="mt-6 flex items-start gap-2 border-l-[3px] border-bad bg-bad/10 px-3 py-2 text-sm text-bad">
          <AlertCircle class="mt-0.5 size-4 shrink-0" aria-hidden />{error()}
        </p>
      )}

      <form onSubmit={onSubmit} class="mt-8 grid gap-6" noValidate>
        <div class="grid gap-2">
          <Label2 htmlFor="username">Username or email</Label2>
          <Input
            id="username"
            ref={(el) => (userRef = el)}
            autocomplete="username"
            autocapitalize="none"
            spellcheck={false}
            required
            value={username()}
            onInput={(e) => {
              setUsername(e.currentTarget.value);
              if (missing().username) setMissing((m) => ({ ...m, username: false }));
            }}
            disabled={busy()}
            class="h-11"
            aria-invalid={missing().username || undefined}
            aria-describedby={missing().username ? "username-missing" : undefined}
          />
          {missing().username && <p id="username-missing" class="text-xs text-bad">Enter your username or email.</p>}
        </div>
        <div class="grid gap-2">
          <Label2
            htmlFor="password"
            right={
              <A
                href="/forgot-password"
                state={{ identifier: username().trim() }}
                class="text-xs text-primary underline-offset-4 hover:underline relative after:absolute after:-inset-x-1 after:-inset-y-3 after:content-['']"
              >
                Forgot password?
              </A>
            }
          >
            Password
          </Label2>
          <div class="relative">
            <Input
              id="password"
              ref={(el) => (passRef = el)}
              type={showPassword() ? "text" : "password"}
              autocomplete="current-password"
              required
              value={password()}
              onInput={(e) => {
                setPassword(e.currentTarget.value);
                if (missing().password) setMissing((m) => ({ ...m, password: false }));
              }}
              disabled={busy()}
              class="h-11 pr-11"
              aria-invalid={missing().password || undefined}
              aria-describedby={missing().password ? "password-missing" : undefined}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword() ? "Hide password" : "Show password"}
              aria-pressed={showPassword()}
              class="absolute top-0.5 right-0.5 grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {showPassword() ? <EyeOff class="size-4" /> : <Eye class="size-4" />}
            </button>
          </div>
          {missing().password && <p id="password-missing" class="text-xs text-bad">Enter your password.</p>}
        </div>
        <Button type="submit" class="group h-11 justify-between font-semibold" disabled={busy()}>
          {busy() ? "Signing in…" : "Sign in"}
          {busy() ? <LoaderCircle class="size-4 animate-spin" /> : <ArrowRight class="size-4 transition-transform group-hover:translate-x-0.5" />}
        </Button>
      </form>

      <Show when={providers() === "loading"}>
        <div class="mt-8 grid gap-4" aria-hidden>
          <span class="h-4" />
          <span class="h-11 animate-pulse rounded-md bg-muted" />
        </div>
      </Show>

      <Show when={providers() === "offline"}>
        <p role="status" class="mt-8 border-l-[3px] border-wait bg-wait/10 px-3 py-2 text-sm leading-relaxed">
          Couldn't reach the server, so Google sign-in can't be shown yet.{" "}
          <button
            type="button"
            class="text-primary underline-offset-4 hover:underline relative after:absolute after:-inset-x-1 after:-inset-y-3 after:content-['']"
            onClick={() => setAttempt((n) => n + 1)}
          >
            Try again
          </button>
        </p>
      </Show>

      <Show when={providers() === "ready" && googleEnabled()}>
        <div class="mt-8 grid gap-4">
          <p class="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
            <span class="h-px flex-1 bg-border" />or<span class="h-px flex-1 bg-border" />
          </p>
          <a
            href={googleLoginUrl}
            class="inline-flex h-11 items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent hover:text-accent-foreground"
          >
            <GoogleIcon />Continue with Google
          </a>
          <p class="text-xs leading-relaxed text-muted-foreground">
            Signed in with Google before and never set a password?{" "}
            <A href="/forgot-password" class="text-primary underline-offset-4 hover:underline">
              Set one with an emailed code.
            </A>
          </p>
        </div>
      </Show>

      <div class="mt-8 border-t border-border/50 pt-4 text-center text-xs text-muted-foreground">
        Don't have an account?{" "}
        <A href="/signup" class="font-medium text-foreground underline-offset-4 hover:underline">
          Create an account
        </A>
      </div>
    </AuthStage>
  );
}
