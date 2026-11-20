import { createEffect, createSignal, For, onCleanup, Show, type JSX } from "solid-js";
import { Camera, Check, KeyRound, LoaderCircle, LogOut, Mail, Pencil, ShieldCheck, Trash2 } from "lucide-solid";
import { toast } from "solid-sonner";

import { AppShell } from "@/components/app-shell";
import { AvatarCropper } from "@/components/avatar-cropper";
import { DeleteAccount } from "@/components/delete-account";
import { ThemeSwitch } from "@/components/theme-control";
import { OtpInput } from "@/components/otp-input";
import { PasswordField, passwordAcceptable } from "@/components/password-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { UserAvatar } from "@/components/user-avatar";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  ago, changeEmail, deleteAvatar, firstName, formatDate, getProfile, revokeOtherSessions, savePassword, sendEmailCode,
  sendPasswordCode, timeZones, updateProfile, uploadAvatar, type Profile as ProfileT,
} from "@/lib/profile";
import { cn } from "@/lib/utils";

const err = (e: unknown, fallback = "Something went wrong. Please try again.") => (e instanceof ApiError ? e.message : fallback);
const MONO = "text-xs font-medium text-muted-foreground";
const LINE_INPUT =
  "h-12 rounded-none border-0 border-b border-input bg-transparent px-0 text-lg shadow-none focus-visible:border-[var(--brand-accent)] focus-visible:ring-0 dark:bg-transparent";

const SECTIONS = [
  { id: "identity", n: "01", label: "About you" },
  { id: "signin", n: "02", label: "Sign-in & contact" },
  { id: "security", n: "03", label: "Security" },
  { id: "record", n: "04", label: "Account record" },
  { id: "appearance", n: "05", label: "Appearance" },
] as const;

/** A section with a big outlined number, a title, and a line of purpose: each one is laid out for its job. */
function Section(props: { id: string; n: string; title: string; lead: string; children: JSX.Element }) {
  return (
    <section id={props.id} aria-labelledby={`${props.id}-h`} class="scroll-mt-8 border-t pt-8 first:border-t-0 first:pt-0">
      <header class="mb-8 flex items-start gap-5">
        <span aria-hidden class="num-badge">{props.n}</span>
        <div class="pt-1.5">
          <h2 id={`${props.id}-h`} class="font-heading text-2xl font-semibold tracking-tight">{props.title}</h2>
          <p class="mt-1 max-w-prose text-sm text-muted-foreground">{props.lead}</p>
        </div>
      </header>
      {props.children}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Header: picture, name, and how complete the profile is
// ---------------------------------------------------------------------------------------------
function completeness(p: ProfileT) {
  const parts = [
    { ok: p.has_avatar, hint: "Add a picture" },
    { ok: !!p.name.trim(), hint: "Add your name" },
    { ok: !!p.job_title.trim(), hint: "Add your job title" },
    { ok: !!p.bio.trim(), hint: "Write a short bio" },
    { ok: !!p.phone.trim(), hint: "Add a phone number" },
    { ok: !!p.email && p.email_verified, hint: "Verify your email" },
  ];
  return { done: parts.filter((x) => x.ok).length, total: parts.length, next: parts.find((x) => !x.ok)?.hint ?? null };
}

function Hero(props: { p: ProfileT; onPick: () => void; onRemove: () => void; busy: boolean }) {
  const c = () => completeness(props.p);
  return (
    <header class="grid items-end gap-8 pb-10 sm:grid-cols-[auto_1fr]">
      <div class="relative w-fit">
        <span aria-hidden class="absolute inset-0 translate-x-2.5 translate-y-2.5 rounded-[30%] bg-[var(--brand-accent)]" />
        <button
          type="button" onClick={props.onPick} disabled={props.busy} aria-label="Change profile picture"
          class="group relative block rounded-[30%]"
        >
          <UserAvatar name={props.p.name} email={props.p.email} version={props.p.avatar_v} class="size-32 sm:size-40" text="text-4xl sm:text-5xl" />
          <span class="absolute inset-0 grid place-items-center rounded-[30%] bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            {props.busy ? <LoaderCircle class="size-6 animate-spin" /> : <span class="grid justify-items-center gap-1 text-xs font-medium"><Camera class="size-5" />{props.p.has_avatar ? "Change" : "Add photo"}</span>}
          </span>
        </button>
        {props.p.has_avatar && (
          <button type="button" onClick={props.onRemove} disabled={props.busy} class="mt-4 inline-flex items-center gap-1 rounded-[4px] text-xs text-muted-foreground hover:text-bad touch:min-h-11">
            <Trash2 class="size-3" aria-hidden />Remove photo
          </button>
        )}
      </div>

      <div class="min-w-0">
        <p class={MONO}>{props.p.role} · since {formatDate(props.p.member_since)}</p>
        <h1 class="mt-2 break-words font-heading text-4xl leading-[1.05] font-semibold tracking-tight sm:text-6xl">{props.p.name || "Your name"}</h1>
        <p class="mt-2 font-mono text-sm text-muted-foreground">
          {props.p.username ? `@${props.p.username}` : props.p.email}
          {props.p.job_title && <span class="font-sans"> · {props.p.job_title}</span>}
        </p>
        <div class="mt-6 max-w-md">
          <div class="flex items-baseline justify-between text-xs">
            <span class={MONO}>Profile {c().done}/{c().total}</span>
            <span class="text-muted-foreground">{c().next ?? "All set. Nicely done."}</span>
          </div>
          <div class="mt-2 flex gap-1" role="progressbar" aria-valuemin={0} aria-valuemax={c().total} aria-valuenow={c().done} aria-label="Profile completeness">
            <For each={Array.from({ length: c().total }, (_, i) => i)}>
              {(i) => <span class={cn("h-1.5 flex-1 rounded-full", i < c().done ? "bg-wait" : "bg-border")} />}
            </For>
          </div>
        </div>
      </div>
    </header>
  );
}

// ---------------------------------------------------------------------------------------------
// 01 About you
// ---------------------------------------------------------------------------------------------
function Identity(props: { p: ProfileT; onSaved: (p: ProfileT) => void }) {
  const [name, setName] = createSignal(props.p.name);
  const [jobTitle, setJobTitle] = createSignal(props.p.job_title);
  const [bio, setBio] = createSignal(props.p.bio);
  const [phone, setPhone] = createSignal(props.p.phone);
  const [timezone, setTimezone] = createSignal(props.p.timezone);
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  createEffect(() => {
    setName(props.p.name);
    setJobTitle(props.p.job_title);
    setBio(props.p.bio);
    setPhone(props.p.phone);
    setTimezone(props.p.timezone);
  });

  const zones = () => timeZones(props.p.timezone);
  const dirty = () =>
    name() !== props.p.name ||
    jobTitle() !== props.p.job_title ||
    bio() !== props.p.bio ||
    phone() !== props.p.phone ||
    timezone() !== props.p.timezone;

  async function save(e: SubmitEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      props.onSaved(await updateProfile({
        name: name(),
        job_title: jobTitle(),
        bio: bio(),
        phone: phone(),
        timezone: timezone(),
      }));
      toast.success("Profile saved");
    } catch (x) {
      setError(err(x));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} class="grid gap-9" noValidate>
      <div class="grid gap-9 sm:grid-cols-2">
        <label class="grid gap-1">
          <span class={MONO}>Full name</span>
          <Input value={name()} onInput={(e) => setName(e.currentTarget.value)} maxLength={80} required autocomplete="name" class={LINE_INPUT} />
        </label>
        <label class="grid gap-1">
          <span class={MONO}>Job title</span>
          <Input value={jobTitle()} onInput={(e) => setJobTitle(e.currentTarget.value)} maxLength={80} placeholder="e.g. Founder, content lead" autocomplete="organization-title" class={LINE_INPUT} />
        </label>
        <label class="grid gap-1">
          <span class={MONO}>Phone</span>
          <Input value={phone()} onInput={(e) => setPhone(e.currentTarget.value)} maxLength={32} inputMode="tel" placeholder="+91 98765 43210" autocomplete="tel" class={LINE_INPUT} />
        </label>
        <label class="grid gap-1">
          <span class={MONO}>Time zone</span>
          <select value={timezone()} onChange={(e) => setTimezone(e.currentTarget.value)} class={cn(LINE_INPUT, "w-full appearance-none outline-none")}>
            <For each={zones()}>
              {(z) => <option value={z} class="bg-background text-base">{z.replace(/_/g, " ")}</option>}
            </For>
          </select>
        </label>
      </div>
      <label class="grid gap-1">
        <span class={cn(MONO, "flex justify-between")}>Short bio <span class="tabular-nums normal-case tracking-normal">{bio().length}/280</span></span>
        <textarea
          value={bio()} onInput={(e) => setBio(e.currentTarget.value)} maxLength={280} rows={3}
          placeholder="A line or two about what you do and what you post."
          class="resize-none rounded-none border-0 border-b border-input bg-transparent py-2 text-lg leading-snug outline-none transition-colors placeholder:text-muted-foreground focus:border-[var(--brand-accent)]"
        />
      </label>
      {error() && <p role="alert" class="text-sm text-destructive">{error()}</p>}

      <div class={cn(
        "fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-30 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-full border border-rule bg-popover/95 py-2 pr-2 pl-5 text-sm shadow-[0_16px_40px_-12px_rgb(0_0_0/0.75)] backdrop-blur transition-[opacity,translate] duration-(--dur-base) ease-(--ease-out) md:bottom-6 md:left-[calc(50%+7.75rem)]",
        dirty() ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0",
      )} aria-hidden={!dirty()}>
        <span class="text-muted-foreground">Unsaved changes</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setName(props.p.name);
            setJobTitle(props.p.job_title);
            setBio(props.p.bio);
            setPhone(props.p.phone);
            setTimezone(props.p.timezone);
          }}
          disabled={saving()}
          tabIndex={dirty() ? 0 : -1}
        >
          Discard
        </Button>
        <Button type="submit" size="sm" class="rounded-full" disabled={saving() || !name().trim()} tabIndex={dirty() ? 0 : -1}>
          {saving() && <LoaderCircle class="size-4 animate-spin mr-1" />}Save
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------
// 02 Sign-in & contact: a ledger (label | value | action), not cards
// ---------------------------------------------------------------------------------------------
function Row(props: { label: string; children: JSX.Element; action?: JSX.Element }) {
  return (
    <div class="grid gap-x-6 gap-y-2 border-b py-5 sm:grid-cols-[9rem_1fr_auto] sm:items-start">
      <dt class={cn(MONO, "pt-1")}>{props.label}</dt>
      <dd class="min-w-0">{props.children}</dd>
      {props.action && <div class="sm:justify-self-end">{props.action}</div>}
    </div>
  );
}

function Pill(props: { tone: "ok" | "warn" | "idle"; children: JSX.Element }) {
  const t = () => ({ ok: "text-ok border-ok/40 bg-ok-solid/10", warn: "text-wait border-wait/40 bg-wait/10", idle: "text-muted-foreground border-border" }[props.tone]);
  return <span class={cn("ml-2 inline-flex h-5 items-center gap-1 rounded-[4px] border px-1.5 align-middle font-sans text-[11px] font-medium normal-case tracking-normal", t())}>{props.children}</span>;
}

function UsernameRow(props: { p: ProfileT; onSaved: (p: ProfileT) => void }) {
  const [editing, setEditing] = createSignal(false);
  const [v, setV] = createSignal(props.p.username ?? "");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  async function save(e: SubmitEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      props.onSaved(await updateProfile({ username: v() }));
      setEditing(false);
      toast.success("Username updated");
    } catch (x) {
      setError(err(x));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Row
      label="Username"
      action={
        !editing() && (
          <Button variant="ghost" size="sm" onClick={() => { setV(props.p.username ?? ""); setEditing(true); }}>
            <Pencil class="size-3.5 mr-1" />{props.p.username ? "Change" : "Add"}
          </Button>
        )
      }
    >
      {editing() ? (
        <form onSubmit={save} class="flex flex-wrap items-start gap-2">
          <div class="grid gap-1">
            <Input value={v()} onInput={(e) => setV(e.currentTarget.value.toLowerCase())} autofocus maxLength={32} autocapitalize="none" spellcheck={false} class="h-10 w-56 font-mono" aria-label="Username" />
            {error() && <p role="alert" class="text-xs text-destructive">{error()}</p>}
          </div>
          <Button type="submit" size="sm" class="h-10" disabled={busy() || !v().trim()}>{busy() && <LoaderCircle class="size-3.5 animate-spin mr-1" />}Save</Button>
          <Button type="button" variant="ghost" size="sm" class="h-10" onClick={() => setEditing(false)}>Cancel</Button>
        </form>
      ) : props.p.username ? <span class="font-mono">@{props.p.username}</span>
        : <span class="text-muted-foreground">Not set. You can sign in with your email instead.</span>}
    </Row>
  );
}

function EmailRow(props: { p: ProfileT; onSaved: (p: ProfileT) => void }) {
  const [stage, setStage] = createSignal<"view" | "enter" | "code">("view");
  const [email, setEmail] = createSignal("");
  const [code, setCode] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const cancel = () => { setStage("view"); setError(null); setCode(""); };

  async function send(e?: SubmitEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await sendEmailCode(email().trim());
      setCode("");
      setStage("code");
      toast.success(`Code sent to ${email().trim().toLowerCase()}`);
    } catch (x) {
      setError(err(x));
    } finally {
      setBusy(false);
    }
  }

  async function verify(v = code()) {
    if (v.length !== 6 || busy()) return;
    setBusy(true);
    setError(null);
    try {
      props.onSaved(await changeEmail(email().trim(), v));
      toast.success("Email confirmed");
      cancel();
    } catch (x) {
      setError(err(x));
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Row
      label="Email"
      action={
        stage() === "view" && (
          <Button variant="ghost" size="sm" onClick={() => { setEmail(props.p.email ?? ""); setStage("enter"); }}>
            <Mail class="size-3.5 mr-1" />{props.p.email ? "Change" : "Add email"}
          </Button>
        )
      }
    >
      {stage() === "view" && (props.p.email ? (
        <div class="break-all">{props.p.email}{props.p.email_verified ? <Pill tone="ok"><Check class="size-3" />Verified</Pill> : <Pill tone="warn">Not verified</Pill>}
          {!props.p.email_verified && <p class="mt-1 text-sm text-muted-foreground">Confirm it with a code so password resets can reach you. Use “Change” and enter this address again.</p>}
        </div>
      ) : <span class="text-muted-foreground">No email yet. Add one to receive password codes.</span>)}

      {stage() === "enter" && (
        <form onSubmit={send} class="flex flex-wrap items-start gap-2">
          <div class="grid gap-1">
            <Input type="email" value={email()} onInput={(e) => setEmail(e.currentTarget.value)} autofocus autocomplete="email" class="h-10 w-72 max-w-full" aria-label="New email address" />
            {error() && <p role="alert" class="text-xs text-destructive">{error()}</p>}
          </div>
          <Button type="submit" size="sm" class="h-10" disabled={busy() || !email().includes("@")}>{busy() && <LoaderCircle class="size-3.5 animate-spin mr-1" />}Send code</Button>
          <Button type="button" variant="ghost" size="sm" class="h-10" onClick={cancel}>Cancel</Button>
        </form>
      )}

      {stage() === "code" && (
        <div class="grid max-w-sm gap-4">
          <p class="text-sm text-muted-foreground">We sent a 6-digit code to <span class="text-foreground">{email().trim().toLowerCase()}</span>.</p>
          <OtpInput value={code()} onChange={(v) => { setCode(v); setError(null); }} onComplete={verify} invalid={!!error()} disabled={busy()} />
          {error() && <p role="alert" class="text-sm text-destructive">{error()}</p>}
          <div class="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => verify()} disabled={busy() || code().length !== 6}>{busy() && <LoaderCircle class="size-3.5 animate-spin mr-1" />}Confirm</Button>
            <Button size="sm" variant="ghost" onClick={() => send()} disabled={busy()}>Resend</Button>
            <Button size="sm" variant="ghost" onClick={cancel}>Cancel</Button>
          </div>
        </div>
      )}
    </Row>
  );
}

function SignIn(props: { p: ProfileT; onSaved: (p: ProfileT) => void }) {
  return (
    <dl class="border-t">
      <UsernameRow p={props.p} onSaved={props.onSaved} />
      <EmailRow p={props.p} onSaved={props.onSaved} />
      <Row
        label="Ways to sign in"
        action={
          <Button variant="ghost" size="sm">
            <a href="#security" class="flex items-center gap-1.5"><KeyRound class="size-3.5" />{props.p.has_password ? "Manage" : "Set a password"}</a>
          </Button>
        }
      >
        <ul class="grid gap-2">
          <li>Password
            {props.p.has_password ? <Pill tone="ok"><Check class="size-3" />On</Pill> : <Pill tone="warn">Not set</Pill>}
            <span class="ml-2 text-sm text-muted-foreground">{props.p.has_password ? (props.p.password_changed_at ? `changed ${ago(props.p.password_changed_at)}` : "") : "you currently sign in with Google"}</span>
          </li>
          <li>Google
            {props.p.google_allowed ? <Pill tone="ok"><Check class="size-3" />Available</Pill> : <Pill tone="idle">Not enabled for this email</Pill>}
          </li>
        </ul>
      </Row>
    </dl>
  );
}

// ---------------------------------------------------------------------------------------------
// 03 Security
// ---------------------------------------------------------------------------------------------
function FirstPassword(props: { p: ProfileT; onDone: (r: Awaited<ReturnType<typeof savePassword>>) => void }) {
  const [step, setStep] = createSignal(0);
  const [code, setCode] = createSignal("");
  const [pw, setPw] = createSignal("");
  const [pw2, setPw2] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [left, setLeft] = createSignal(0);

  createEffect(() => {
    if (left() <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    onCleanup(() => clearTimeout(t));
  });

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const r = await sendPasswordCode();
      setLeft(r.cooldown ?? 60);
      setCode("");
      setStep(1);
      toast.success(`Code sent to ${props.p.email}`);
    } catch (x) {
      setError(err(x));
      if (x instanceof ApiError && x.retryAfter) setLeft(x.retryAfter);
    } finally {
      setBusy(false);
    }
  }

  async function finish(e: SubmitEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      props.onDone(await savePassword({ new_password: pw(), code: code() }));
    } catch (x) {
      setError(err(x));
      if (x instanceof ApiError && x.status === 400) {
        setStep(1);
        setCode("");
      }
    } finally {
      setBusy(false);
    }
  }

  const steps = ["Send a code", "Enter the code", "Choose a password"];
  return (
    <div class="grid gap-8 lg:grid-cols-[14rem_1fr]">
      <div>
        <p class="border-l-2 border-[var(--brand-accent)] pl-3 text-sm leading-relaxed">
          You sign in with Google, so this account has <strong class="font-semibold">no password</strong>. Add one and you can also sign in with your email.
        </p>
        <ol class="relative mt-8 grid gap-6 pl-8 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-px before:bg-border">
          <For each={steps}>
            {(s, i) => (
              <li class={cn("relative text-sm", i() > step() ? "text-muted-foreground" : i() === step() ? "font-medium" : "text-muted-foreground")}>
                <span class={cn("absolute top-0 -left-8 grid size-6 place-items-center rounded-full border bg-background font-mono text-[11px]", i() < step() && "border-ok-solid bg-ok-solid text-background", i() === step() && "border-signal text-signal")}>
                  {i() < step() ? <><Check class="size-3.5" aria-hidden /><span class="sr-only">(done)</span></> : i() + 1}
                </span>
                {s}
              </li>
            )}
          </For>
        </ol>
      </div>

      <div class="max-w-md">
        {!props.p.email ? (
          <p class="text-sm text-muted-foreground">Add an email address in <a href="#signin" class="text-primary underline-offset-4 hover:underline">Sign-in &amp; contact</a> first. That's where the code is sent.</p>
        ) : step() === 0 ? (
          <div class="grid gap-4">
            <p class="text-sm text-muted-foreground">We'll email a 6-digit code to <span class="text-foreground">{props.p.email}</span> to prove it's you.</p>
            {error() && <p role="alert" class="text-sm text-destructive">{error()}</p>}
            <Button class="w-fit" onClick={send} disabled={busy()}>{busy() ? <LoaderCircle class="size-4 animate-spin mr-1" /> : <Mail class="size-4 mr-1" />}Email me a code</Button>
          </div>
        ) : step() === 1 ? (
          <div class="grid gap-5">
            <p class="text-sm text-muted-foreground">Enter the code we sent to <span class="text-foreground">{props.p.email}</span>.</p>
            <OtpInput value={code()} onChange={(v) => { setCode(v); setError(null); }} onComplete={() => setStep(2)} invalid={!!error()} />
            {error() && <p role="alert" class="text-sm text-destructive">{error()}</p>}
            <div class="flex flex-wrap items-center gap-3 text-sm">
              <Button size="sm" onClick={() => setStep(2)} disabled={code().length !== 6}>Continue</Button>
              {left() > 0 ? <span class="tabular-nums text-muted-foreground">Resend in 0:{String(left()).padStart(2, "0")}</span>
                : <button type="button" class="text-primary underline-offset-4 hover:underline" onClick={send} disabled={busy()}>Send a new code</button>}
            </div>
          </div>
        ) : (
          <form onSubmit={finish} class="grid gap-5" noValidate>
            <PasswordField label="New password" value={pw()} onChange={setPw} meter identity={[props.p.username, props.p.email, props.p.name]} autoFocus disabled={busy()} />
            <PasswordField label="Type it again" value={pw2()} onChange={setPw2} disabled={busy()} error={pw2() && pw() !== pw2() ? "These don't match yet." : null} />
            {error() && <p role="alert" class="text-sm text-destructive">{error()}</p>}
            <div class="flex gap-2">
              <Button type="submit" disabled={busy() || !passwordAcceptable(pw(), props.p.username, props.p.email, props.p.name) || pw() !== pw2()}>{busy() && <LoaderCircle class="size-4 animate-spin mr-1" />}Set password</Button>
              <Button type="button" variant="ghost" onClick={() => setStep(1)}>Back</Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function ChangePassword(props: { p: ProfileT; onDone: (r: Awaited<ReturnType<typeof savePassword>>) => void }) {
  const [cur, setCur] = createSignal("");
  const [pw, setPw] = createSignal("");
  const [pw2, setPw2] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      props.onDone(await savePassword({ new_password: pw(), current_password: cur() }));
      setCur("");
      setPw("");
      setPw2("");
    } catch (x) {
      setError(err(x));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} class="grid max-w-md gap-5" noValidate>
      <PasswordField label="Current password" value={cur()} onChange={setCur} autoComplete="current-password" disabled={busy()} />
      <PasswordField label="New password" value={pw()} onChange={setPw} meter identity={[props.p.username, props.p.email, props.p.name]} disabled={busy()} />
      <PasswordField label="Type it again" value={pw2()} onChange={setPw2} disabled={busy()} error={pw2() && pw() !== pw2() ? "These don't match yet." : null} />
      {error() && <p role="alert" class="text-sm text-destructive">{error()}</p>}
      <div class="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy() || !cur() || !passwordAcceptable(pw(), props.p.username, props.p.email, props.p.name) || pw() !== pw2()}>{busy() && <LoaderCircle class="size-4 animate-spin mr-1" />}Update password</Button>
        <span class="text-xs text-muted-foreground">Other devices will be signed out. Forgot the current one? Sign out, then use “Forgot password?”.</span>
      </div>
    </form>
  );
}

function OtherDevices(props: { onDone: (csrf: string) => void }) {
  const [armed, setArmed] = createSignal(false);
  const [busy, setBusy] = createSignal(false);

  createEffect(() => {
    if (!armed()) return;
    const t = setTimeout(() => setArmed(false), 4000);
    onCleanup(() => clearTimeout(t));
  });

  async function go() {
    if (!armed()) return setArmed(true);
    setBusy(true);
    try {
      const r = await revokeOtherSessions();
      props.onDone(r.csrf);
      toast.success("Signed out everywhere else");
    } catch (x) {
      toast.error(err(x));
    } finally {
      setBusy(false);
      setArmed(false);
    }
  }

  return (
    <div class="mt-10 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
      <div>
        <p class="font-medium">Signed in somewhere you don't recognise?</p>
        <p class="text-sm text-muted-foreground">Sign out every other device. You'll stay signed in here.</p>
      </div>
      <Button variant={armed() ? "destructive" : "outline"} onClick={go} disabled={busy()}>
        {busy() ? <LoaderCircle class="size-4 animate-spin mr-1" /> : <LogOut class="size-4 mr-1" />}{armed() ? "Tap again to confirm" : "Sign out other devices"}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// 04 Account record: a receipt, in mono
// ---------------------------------------------------------------------------------------------
function Record(props: { p: ProfileT }) {
  const rows = () => [
    ["Account", `#${String(props.p.id).padStart(4, "0")}`],
    ["Role", props.p.role],
    ["Member since", formatDate(props.p.member_since)],
    ["Last sign-in", props.p.last_login_at ? `${formatDate(props.p.last_login_at)} · ${ago(props.p.last_login_at)}` : "this is your first one"],
    ["Password changed", props.p.password_changed_at ? ago(props.p.password_changed_at) : props.p.has_password ? "set by the admin setup" : "no password"],
    ["Time zone", props.p.timezone.replace(/_/g, " ")],
  ] as [string, string][];

  return (
    <dl class="max-w-xl rounded-lg border border-dashed bg-[color-mix(in_srgb,var(--brand-text)_2%,transparent)] p-5 font-mono text-sm">
      <For each={rows()}>
        {([k, v]) => (
          <div class="flex items-baseline gap-3 py-1.5">
            <dt class="text-muted-foreground">{k}</dt>
            <span aria-hidden class="flex-1 translate-y-[-3px] border-b border-dotted border-foreground/20" />
            <dd class="text-right">{v}</dd>
          </div>
        )}
      </For>
    </dl>
  );
}

// ---------------------------------------------------------------------------------------------
export default function ProfilePage() {
  const { patchUser, setCsrf } = useAuth();
  const [p, setP] = createSignal<ProfileT | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [crop, setCrop] = createSignal<File | null>(null);
  const [photoBusy, setPhotoBusy] = createSignal(false);
  const [active, setActive] = createSignal<string>("identity");
  let pickerRef: HTMLInputElement | undefined;

  const accept = (next: ProfileT) => {
    setP(next);
    patchUser({
      name: next.name || next.username || next.email || "",
      username: next.username,
      email: next.email,
      avatar_v: next.avatar_v,
      has_password: next.has_password,
    });
  };

  createEffect(() => {
    getProfile()
      .then(setP)
      .catch((x) => setError(err(x, "Couldn't load your profile.")));
  });

  createEffect(() => {
    const prof = p();
    if (!prof) return;
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vis) setActive(vis.target.id);
      },
      { rootMargin: "-15% 0px -70% 0px" }
    );
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    });
    onCleanup(() => io.disconnect());
  });

  async function savePhoto(blob: Blob) {
    setPhotoBusy(true);
    try {
      accept(await uploadAvatar(blob));
      setCrop(null);
      toast.success("Picture updated");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    try {
      accept(await deleteAvatar());
      toast.success("Picture removed");
    } catch (x) {
      toast.error(err(x));
    } finally {
      setPhotoBusy(false);
    }
  }

  function onPassword(r: Awaited<ReturnType<typeof savePassword>>) {
    setCsrf(r.csrf);
    accept(r.profile);
    toast.success(r.profile.has_password ? "Password saved. Other devices were signed out." : "Password saved");
  }

  return (
    <AppShell>
      <div class="mx-auto max-w-5xl px-5 py-8 md:px-10 md:py-12">
        {error() && <p role="alert" class="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{error()}</p>}
        {!p() && !error() && (
          <div class="grid gap-6" role="status" aria-label="Loading your profile">
            <div class="flex gap-6"><Skeleton class="size-36 rounded-[30%]" /><div class="grid flex-1 content-end gap-3"><Skeleton class="h-4 w-40" /><Skeleton class="h-12 w-3/4" /></div></div>
            <Skeleton class="h-64 w-full" />
          </div>
        )}

        <Show when={p()}>
          {(prof) => (
            <>
              <Hero p={prof()} onPick={() => pickerRef?.click()} onRemove={removePhoto} busy={photoBusy()} />
              <input
                ref={(el) => (pickerRef = el)}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                class="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (!f) return;
                  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) {
                    toast.error("Use a JPEG, PNG or WebP picture.");
                  } else {
                    setCrop(f);
                  }
                }}
              />

              <div class="grid gap-12 lg:grid-cols-[11rem_1fr]">
                <nav aria-label="Profile sections" class="sticky top-8 hidden h-fit lg:block">
                  <ul class="grid gap-1 border-l">
                    <For each={SECTIONS}>
                      {(s) => (
                        <li>
                          <a
                            href={`#${s.id}`}
                            aria-current={active() === s.id ? "true" : undefined}
                            class={cn(
                              "-ml-px flex items-baseline gap-3 border-l-2 py-1.5 pl-4 text-sm transition-colors",
                              active() === s.id ? "border-[var(--brand-accent)] text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                            )}
                          >
                            <span class="font-mono text-[11px] tabular-nums">{s.n}</span>{s.label}
                          </a>
                        </li>
                      )}
                    </For>
                  </ul>
                  <p class="mt-8 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                    <ShieldCheck class="mt-0.5 size-3.5 shrink-0" />Hi {firstName(prof().name)}. Changes to your password or email always ask for proof first.
                  </p>
                </nav>

                <div class="grid min-w-0 gap-14">
                  <Section id="identity" n="01" title="About you" lead="What shows next to your name around the dashboard.">
                    <Identity p={prof()} onSaved={accept} />
                  </Section>
                  <Section id="signin" n="02" title="Sign-in & contact" lead="How you get in, and where we reach you.">
                    <SignIn p={prof()} onSaved={accept} />
                  </Section>
                  <Section id="security" n="03" title="Security" lead={prof().has_password ? "Keep your password fresh and your sessions tidy." : "Add a password so Google isn't the only way in."}>
                    {prof().has_password ? <ChangePassword p={prof()} onDone={onPassword} /> : <FirstPassword p={prof()} onDone={onPassword} />}
                    <OtherDevices onDone={(csrf) => setCsrf(csrf)} />
                    <DeleteAccount p={prof()} />
                  </Section>
                  <Section id="record" n="04" title="Account record" lead="The facts on file. Read-only.">
                    <Record p={prof()} />
                  </Section>
                  <Section id="appearance" n="05" title="Appearance" lead="Light, dark, or follow your device.">
                    <ThemeSwitch />
                  </Section>
                </div>
              </div>
            </>
          )}
        </Show>
      </div>
      <AvatarCropper file={crop()} onCancel={() => setCrop(null)} onSave={savePhoto} />
    </AppShell>
  );
}
