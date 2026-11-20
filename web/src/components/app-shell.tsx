import { createSignal, For, onCleanup, Show, type JSX } from "solid-js";
import { A, useLocation } from "@solidjs/router";
import { CreditCard, FileText, LayoutDashboard, LogOut, ScrollText, Settings2, ShieldCheck, Sparkles } from "lucide-solid";
import { toast } from "solid-sonner";

import { SupportImpersonationBanner } from "@/components/admin/SupportImpersonationBanner";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-control";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { useAuth } from "@/lib/auth";
import { getSlots } from "@/lib/generate";
import type { Slot, SlotState } from "@/lib/generate-format";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, ready: true, adminOnly: false },
  { to: "/posts", label: "Posts", icon: FileText, ready: true, adminOnly: false },
  { to: "/generate", label: "Generate", icon: Sparkles, ready: true, adminOnly: false },
  { to: "/config", label: "Config", icon: Settings2, ready: true, adminOnly: false },
  { to: "/subscription", label: "Subscription", icon: CreditCard, ready: true, adminOnly: false },
  { to: "/logs", label: "Logs", icon: ScrollText, ready: true, adminOnly: false },
  { to: "/admin", label: "Admin Console", icon: ShieldCheck, ready: true, adminOnly: true },
];

/** Sidebar sections. Items are looked up in NAV by path, so flipping `ready` above is all a page needs. */
const GROUPS: { label: string; paths: string[] }[] = [
  { label: "Desk", paths: ["/dashboard", "/posts", "/generate"] },
  { label: "Setup", paths: ["/config", "/subscription"] },
  { label: "Record", paths: ["/logs"] },
  { label: "Operator", paths: ["/admin"] },
];

type NavEntry = (typeof NAV)[number] & { n: string };
const ENTRIES: NavEntry[] = NAV.map((e, i) => ({ ...e, n: String(i + 1).padStart(2, "0") }));

function buildGrouped(isAdmin: boolean) {
  const visible = ENTRIES.filter((e) => !e.adminOnly || isAdmin);
  return GROUPS.map((g, gi) => ({
    label: g.label,
    // anything not listed in a group lands in the last one, so a new NAV entry is never lost
    items: visible.filter((e) => g.paths.includes(e.to) || (gi === GROUPS.length - 1 && !GROUPS.some((x) => x.paths.includes(e.to)))),
  })).filter((g) => g.items.length);
}

const MONO = "text-xs font-medium text-muted-foreground";

// ---------------------------------------------------------------------------------------------
// Desktop navigation: an index, not a list of pills
// ---------------------------------------------------------------------------------------------
function SideNav(props: { isAdmin: boolean }) {
  const location = useLocation();
  const grouped = () => buildGrouped(props.isAdmin);

  return (
    <nav aria-label="Main" class="grid gap-6">
      <For each={grouped()}>
        {(g) => (
          <div class="grid gap-0.5">
            <p class={cn(MONO, "mb-1.5 flex items-center gap-2 px-3")} aria-hidden>
              {g.label}<span class="h-px flex-1 bg-border" />
            </p>
            <For each={g.items}>
              {({ to, label, icon: Icon, ready, n }) => {
                const isActive = () => location.pathname.startsWith(to);
                return ready ? (
                  <A
                    href={to}
                    class={cn(
                      "group/nav relative flex h-9 items-center gap-3 rounded-md pr-2.5 pl-3 text-sm transition-colors duration-(--dur-fast)",
                      isActive() ? "font-medium text-foreground" : "text-muted-foreground hover:bg-raised hover:text-foreground"
                    )}
                  >
                    {/* the bookmark: a signal tab on the sidebar's edge */}
                    <span
                      aria-hidden
                      class={cn(
                        "absolute top-1.5 bottom-1.5 -left-4 w-[3px] rounded-r-[2px] bg-signal transition-opacity duration-(--dur-base)",
                        isActive() ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <span aria-hidden class={cn("w-5 font-mono text-[11px] tabular-nums", isActive() ? "text-signal" : "text-muted-foreground")}>{n}</span>
                    <span class="flex-1">{label}</span>
                    <Icon aria-hidden class={cn("size-4 shrink-0", isActive() ? "text-primary" : "opacity-55 group-hover/nav:opacity-90")} />
                  </A>
                ) : (
                  <span
                    title="Coming in a later phase"
                    aria-disabled
                    class="flex h-9 cursor-not-allowed items-center gap-3 pr-2.5 pl-3 text-sm text-muted-foreground/75"
                  >
                    <span aria-hidden class="w-5 font-mono text-[11px] tabular-nums">{n}</span>
                    <span class="flex-1">{label}</span>
                    <span class="rounded-[3px] border border-dashed border-border px-1 font-mono text-[9px] tracking-[0.14em] uppercase">soon</span>
                  </span>
                );
              }}
            </For>
          </div>
        )}
      </For>
    </nav>
  );
}

// ---------------------------------------------------------------------------------------------
// "Today" strip: the IST clock and today's posting slots, at a glance from any page
// ---------------------------------------------------------------------------------------------
const IST_TIME = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
const IST_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const IST_DAY = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });

const SLOT: Record<SlotState, { word: string; dot: string }> = {
  generated: { word: "made", dot: "bg-ok" },
  generating: { word: "making", dot: "bg-go" },
  failed: { word: "failed", dot: "bg-bad" },
  late: { word: "late", dot: "bg-wait" },
  upcoming: { word: "open", dot: "border border-muted-foreground/70" },
  skipped: { word: "skipped", dot: "bg-muted-foreground/50" },
  stale: { word: "missed", dot: "bg-muted-foreground/50" },
};

function useToday() {
  const [now, setNow] = createSignal(Date.now());
  const [slots, setSlots] = createSignal<Slot[] | null>(null);

  const t1 = setInterval(() => setNow(Date.now()), 30000);
  onCleanup(() => clearInterval(t1));

  const ctrl = new AbortController();
  const load = () => {
    if (document.hidden) return;
    getSlots(ctrl.signal).then((r) => setSlots(Array.isArray(r?.slots) ? r.slots : null)).catch(() => {});
  };
  load();
  const t2 = setInterval(load, 5 * 60000);
  onCleanup(() => {
    clearInterval(t2);
    ctrl.abort();
  });

  const today = () => {
    const s = slots();
    const d = IST_DATE.format(now());
    return s?.filter((x) => x.date === d) ?? null;
  };

  return { now, today };
}

function TodayStrip() {
  const { now, today } = useToday();
  return (
    <section aria-label="Today" class="mx-3 grid gap-2 border-t border-dashed border-border pt-4">
      <div class="flex items-baseline justify-between">
        <span class={MONO}>{IST_DAY.format(now()).replace(",", "")}</span>
        <span class="font-mono text-xs tabular-nums text-foreground">{IST_TIME.format(now())}<span class="ml-1 text-[10px] text-muted-foreground">IST</span></span>
      </div>
      <Show when={today() && today()!.length > 0}>
        <A href="/generate" class="-mx-1.5 grid gap-1 rounded-md px-1.5 py-1 transition-colors hover:bg-raised" aria-label={`Today's slots: ${today()!.map((s) => `${s.time} ${SLOT[s.state]?.word ?? s.state}`).join(", ")}. Open Generate.`}>
          <For each={today()!}>
            {(s) => (
              <span class="flex items-center gap-2 font-mono text-[11px]" aria-hidden>
                <span class="tabular-nums text-foreground/90">{s.time}</span>
                <span class="h-px flex-1 border-b border-dotted border-rule" />
                <span class={cn("size-1.5 rounded-full", SLOT[s.state]?.dot ?? "bg-muted-foreground/50")} />
                <span class="w-12 text-muted-foreground">{SLOT[s.state]?.word ?? s.state}</span>
              </span>
            )}
          </For>
        </A>
      </Show>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
export function AppShell(props: { children: JSX.Element }) {
  const { user, logout } = useAuth();
  const [busy, setBusy] = createSignal(false);
  const location = useLocation();
  const isAdmin = () => {
    const u = user();
    return (u?.role === "owner" || u?.role === "admin") && !u?.impersonated_by;
  };
  const here = () =>
    ENTRIES.find((e) => location.pathname.startsWith(e.to)) ??
    (location.pathname.startsWith("/profile") ? { label: "Profile", n: "··" } : null);
  const display = () => {
    const u = user();
    return u?.name || u?.username || u?.email;
  };

  async function onLogout() {
    setBusy(true);
    try {
      await logout();
    } catch {
      toast.error("Couldn't sign out. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div class="min-h-dvh flex flex-col">
      <SupportImpersonationBanner />
      <div class="min-h-0 flex-1 md:grid md:grid-cols-[15.5rem_minmax(0,1fr)]">
        {/* desktop sidebar: the column carries the surface so it runs the full page height */}
        <div class="hidden border-r border-sidebar-border bg-sidebar md:block">
          <aside class="sticky top-0 flex h-dvh flex-col gap-7 overflow-y-auto px-4 pt-5 pb-4">
            <A href="/dashboard" class="flex items-center gap-3 rounded-md px-2 py-1" aria-label="Mintly, go to Dashboard">
              <Logo class="size-8 rounded-[9px] text-[11px]" />
              <span class="grid leading-tight">
                <span class="font-heading text-[15px] font-semibold tracking-tight">mintly</span>
                <span class="text-[11px] text-muted-foreground">content desk</span>
              </span>
            </A>

            <SideNav isAdmin={isAdmin()} />

            <div class="mt-auto grid gap-4">
              <TodayStrip />
              <div class="flex items-center gap-1 border-t border-border pt-3">
                <A
                  href="/profile"
                  class={cn(
                    "flex min-w-0 flex-1 items-center gap-3 rounded-md p-1.5 transition-colors duration-(--dur-fast)",
                    location.pathname.startsWith("/profile") ? "bg-raised" : "hover:bg-raised"
                  )}
                >
                  <UserAvatar name={user()?.name} email={user()?.email} version={user()?.avatar_v} class="size-9" text="text-xs" />
                  <span class="min-w-0 leading-tight">
                    <span class="block truncate text-sm font-medium">{display()}</span>
                    <span class="block truncate text-xs text-muted-foreground">View profile</span>
                  </span>
                </A>
                <ThemeToggle />
                <Button variant="ghost" size="icon" onClick={onLogout} disabled={busy()} aria-label="Sign out" title="Sign out">
                  <LogOut class="size-4" />
                </Button>
              </div>
            </div>
          </aside>
        </div>

        {/* mobile top bar: where you are, and who you are */}
        <header class="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur md:hidden">
          <A href="/dashboard" aria-label="Mintly, go to Dashboard" class="rounded-[9px]">
            <Logo class="size-8 rounded-[9px] text-[11px]" />
          </A>
          {here() ? (
            <span class="flex min-w-0 items-baseline gap-2">
              <span aria-hidden class="font-mono text-[11px] text-signal">{here()!.n}</span>
              <span class="truncate font-heading font-semibold tracking-tight">{here()!.label}</span>
            </span>
          ) : (
            <span class="font-heading font-semibold tracking-tight">mintly</span>
          )}
          <A href="/profile" aria-label="Your profile" class="ml-auto grid size-10 place-items-center rounded-[30%]">
            <UserAvatar name={user()?.name} email={user()?.email} version={user()?.avatar_v} class="size-8" text="text-xs" />
          </A>
          <ThemeToggle />
          <Button variant="ghost" size="icon" onClick={onLogout} disabled={busy()} aria-label="Sign out">
            <LogOut class="size-4" />
          </Button>
        </header>

        <main class="min-w-0 pb-24 md:pb-0">{props.children}</main>

        {/* mobile bottom bar: only the places you can go; the active one carries the signal tab on its top edge */}
        <nav
          aria-label="Main"
          class="fixed inset-x-0 bottom-0 z-20 flex border-t border-border bg-background/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        >
          <For each={ENTRIES.filter((e) => e.ready && (!e.adminOnly || isAdmin()))}>
            {({ to, label, icon: Icon }) => {
              const isActive = () => location.pathname.startsWith(to);
              return (
                <A
                  href={to}
                  class={cn(
                    "relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] transition-colors duration-(--dur-fast)",
                    isActive() ? "font-medium text-foreground" : "text-muted-foreground"
                  )}
                >
                  <span
                    aria-hidden
                    class={cn(
                      "absolute top-0 inset-x-4 h-0.5 rounded-b-[2px] bg-signal transition-opacity",
                      isActive() ? "opacity-100" : "opacity-0"
                    )}
                  />
                  <Icon aria-hidden class={cn("size-[18px]", isActive() && "text-primary")} />
                  {label}
                </A>
              );
            }}
          </For>
        </nav>
      </div>
    </div>
  );
}
