import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { A, useSearchParams } from "@solidjs/router";
import { RefreshCw, TriangleAlert } from "lucide-solid";

import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { QuickConnectBanner } from "@/components/dashboard/quick-connect-banner";
import { Cadence } from "@/components/dashboard/cadence";
import { PipelineConsole, Turnaround } from "@/components/dashboard/engine";
import { Funnel, Mix } from "@/components/dashboard/funnel-mix";
import { KpiStrip } from "@/components/dashboard/kpi-strip";
import { DashCtx, DashSkeleton, MONO, SampleMark, Segmented, SectionHead, useDash } from "@/components/dashboard/primitives";
import { NextSlotsCard, RightNow } from "@/components/dashboard/right-now";
import { Feed, Gallery, Platforms, Roadmap } from "@/components/dashboard/shipped";
import { Button } from "@/components/ui/button";
import { cadenceSummary, pickWorkspace, timeIST, type Overview } from "@/lib/dashboard-format";
import { storeWorkspace, storedWorkspace, useOverview, type Workspace } from "@/lib/dashboard";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

/** Non-dismissible, part of the page (and of any screenshot): nobody mistakes the demo for a real account. */
function DemoBanner(props: { handle: string }) {
  return (
    <div
      role="note"
      class="sticky top-14 z-10 flex flex-wrap items-center gap-x-3 gap-y-0.5 border-y border-[var(--brand-accent)]/60 bg-[color-mix(in_srgb,var(--brand-accent)_16%,var(--brand-bg))] px-4 py-2 md:top-0 md:px-8"
    >
      <span aria-hidden class="h-4 w-1 shrink-0 rounded bg-[var(--brand-accent)]" />
      <strong class="font-mono text-xs tracking-[0.14em] text-[var(--brand-accent)] uppercase">Demo workspace</strong>
      <span class="text-sm text-foreground/90">Sample data, not a real account{props.handle ? ` · ${props.handle}` : ""}. Actions and links are off.</span>
    </div>
  );
}

function Stamp(props: { data: Overview | null; fetchedAt: number | null; stale: boolean; loading: boolean; onRefresh: () => void }) {
  return (
    <div class="flex items-center gap-2 text-xs text-muted-foreground">
      {props.fetchedAt && (
        <span title="Refreshes every minute while this tab is open" class={props.stale ? undefined : "max-sm:hidden"}>
          as of <span class="font-mono text-foreground/80">{timeIST(new Date(props.fetchedAt).toISOString())}</span> IST
          {props.stale && <span class="ml-1.5 rounded border border-[var(--brand-accent)]/60 px-1 py-px text-[10px] text-[var(--brand-accent)]">stale</span>}
        </span>
      )}
      <Button variant="outline" size="sm" class="touch:h-11 touch:min-w-11" onClick={props.onRefresh} disabled={props.loading && !props.data} aria-label="Refresh the dashboard">
        <RefreshCw class={cn("size-3.5 mr-1.5", props.loading ? "animate-spin" : "")} />
        <span class="hidden sm:inline">Refresh</span>
      </Button>
    </div>
  );
}

function Body(props: { data: Overview }) {
  const dash = useDash();
  const cadenceHint = () => (props.data.cadence.ok ? cadenceSummary(props.data.cadence) : undefined);
  return (
    <div class="grid grid-cols-[minmax(0,1fr)] gap-12">
      {/* phone order: sentence + what needs you, the numbers, then the slots; wide: hero beside slots, numbers below */}
      <div class="grid grid-cols-[minmax(0,1fr)] gap-y-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-x-8 lg:gap-y-10">
        <RightNow data={props.data} />
        <div class="order-3 grid lg:order-2"><NextSlotsCard data={props.data} /></div>
        <div class="relative order-2 lg:order-3 lg:col-span-2"><SampleMark class="-top-2 bg-background" /><KpiStrip data={props.data} /></div>
      </div>

      <section aria-labelledby="cad-h">
        <SectionHead id="cad-h" n="01" title="Do we ship every day?" hint={cadenceHint()} />
        <Cadence data={props.data} />
      </section>

      <section aria-labelledby="mix-h">
        <SectionHead id="mix-h" n="02" title="Does it follow the strategy?" hint="Funnel of what was drafted, and the topic mix against your targets" />
        <div class="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
          <Funnel data={props.data} />
          <Mix data={props.data} />
        </div>
      </section>

      <section aria-labelledby="eng-h">
        <SectionHead id="eng-h" n="03" title="Is the engine healthy?" hint="Reliability of generation and publishing, and how quickly you respond" />
        <div class="grid grid-cols-[minmax(0,1fr)] gap-5 rounded-3xl bg-card p-5 ring-1 ring-border sm:p-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-x-8">
          <PipelineConsole data={props.data} />
          <Turnaround data={props.data} />
        </div>
      </section>

      <section aria-labelledby="ship-h">
        <SectionHead id="ship-h" n="04" title="What has shipped" hint="Where it landed, and what happened along the way" />
        <div class="grid grid-cols-[minmax(0,1fr)] gap-6">
          <Platforms data={props.data} />
          <Gallery data={props.data} />
          <Feed data={props.data} />
          <Roadmap />
        </div>
      </section>
      {dash.demo && <p class={cn(MONO, "text-center text-[10px]")}>End of the sample workspace</p>}
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const first = () => (user()?.name || user()?.username || "").trim().split(/\s+/)[0];
  const hour = () => Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date()));
  const greet = () => (hour() < 12 ? "Good morning" : hour() < 17 ? "Good afternoon" : "Good evening");
  const [, setParams] = useSearchParams();
  const [demoOk, setDemoOk] = createSignal(true);
  const [workspace, setWorkspace] = createSignal<Workspace>(pickWorkspace(window.location.search, storedWorkspace(), true));
  const [range, setRange] = createSignal<30 | 90>(30);
  const [now, setNow] = createSignal(Date.now());
  const [introDone, setIntroDone] = createSignal(false);

  const demoOff = () => {
    setDemoOk(false);
    setWorkspace("live");
    storeWorkspace("live");
    setParams({ workspace: undefined });
  };

  const { data, error, loading, fetchedAt, stale, reload } = useOverview(range, workspace, demoOff);
  const demo = () => workspace() === "demo";

  createEffect(() => {
    const d = data();
    if (d && d.config.demo_enabled === false && demoOk()) setDemoOk(false);
  });

  const intro = () => !!data() && !introDone();
  createEffect(() => {
    if (!data() || introDone()) return;
    const t = setTimeout(() => setIntroDone(true), 1500);
    onCleanup(() => clearTimeout(t));
  });

  const t = setInterval(() => setNow(Date.now()), 30000);
  onCleanup(() => clearInterval(t));

  createEffect(() => {
    const prev = document.title;
    document.title = demo() ? "[DEMO] Dashboard" : "Dashboard";
    onCleanup(() => { document.title = prev; });
  });

  function pick(w: Workspace) {
    setWorkspace(w);
    storeWorkspace(w);
    setParams({ workspace: undefined });
  }

  const handle = () => data()?.handle ?? "";

  return (
    <AppShell>
      <DashCtx.Provider value={{ get demo() { return demo(); }, get now() { return now(); }, get intro() { return intro(); } }}>
        <Show when={demo()}>
          <DemoBanner handle={data()?.workspace === "demo" ? handle() : "@demo_dev_daily"} />
        </Show>
        <div class="mx-auto grid max-w-[78rem] grid-cols-[minmax(0,1fr)] gap-7 px-4 py-6 md:px-8 md:py-9">
          <PageHeader
            index="01"
            eyebrow={<span class="truncate">Control room{!demo() && handle() ? ` · ${handle()}` : ""}</span>}
            title={first() ? `${greet()}, ${first()}` : greet()}
            lead="Here's what needs you today, what goes out next, and how your desk is doing."
            actions={
              <>
                {(demoOk() || demo()) && (
                  <Segmented<Workspace>
                    label="Workspace"
                    value={workspace()}
                    onChange={pick}
                    options={[
                      { value: "live", label: "Live" },
                      { value: "demo", label: <><span class="sm:hidden">Demo</span><span class="hidden sm:inline">Demo workspace</span></> },
                    ]}
                  />
                )}
                <Segmented<30 | 90>
                  label="Time window"
                  value={range()}
                  onChange={setRange}
                  options={[
                    { value: 30, label: <>30<span class="hidden sm:inline"> days</span><span class="sm:hidden">d</span></> },
                    { value: 90, label: <>90<span class="hidden sm:inline"> days</span><span class="sm:hidden">d</span></> },
                  ]}
                />
                <Stamp
                  data={data()}
                  fetchedAt={fetchedAt()}
                  stale={stale()}
                  loading={loading()}
                  onRefresh={() => void reload()}
                />
              </>
            }
          />

          <QuickConnectBanner />

          {error() && (
            <div role="alert" class="flex flex-wrap items-center gap-3 border-l-[3px] border-bad bg-bad/10 py-2.5 pr-3 pl-4 text-sm text-bad">
              <TriangleAlert class="size-4 shrink-0" aria-hidden />
              <span class="min-w-0 flex-1">
                {data() ? "Couldn't refresh. Showing the last numbers loaded; they are marked stale." : (
                  <>Couldn't load the dashboard ({error()}). This is not an all-clear: <A href="/posts" class="underline underline-offset-4">open Posts</A> to check what needs you.</>
                )}
              </span>
              <Button variant="outline" size="sm" onClick={() => void reload()}>Try again</Button>
            </div>
          )}

          <Show
            when={data()}
            fallback={
              <Show when={!error() || loading()}>
                <DashSkeleton days={range()} />
              </Show>
            }
          >
            {(d) => <Body data={d()} />}
          </Show>
        </div>
      </DashCtx.Provider>
    </AppShell>
  );
}
