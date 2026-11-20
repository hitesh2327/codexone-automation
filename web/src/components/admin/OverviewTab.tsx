import { createSignal, For, Show } from "solid-js";
import { AlertTriangle, CheckCircle2, Download, IndianRupee, Layers, Radio, RefreshCw, Users, Zap } from "lucide-solid";
import { toast } from "solid-sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadGstCsv, type AdminOverview } from "@/lib/admin";
import { cn } from "@/lib/utils";

const inr = (n: number) => `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n)}`;

export function OverviewTab(props: { data: AdminOverview; onJumpTab: (tab: string) => void }) {
  const [exporting, setExporting] = createSignal(false);
  const revenue = () => props.data.revenue;
  const jobs = () => props.data.jobs;
  const failures = () => props.data.failures;
  const yt = () => props.data.youtube_quota;
  const oauth = () => props.data.oauth_health;
  const totalJobs24h = () => Object.values(jobs().counts_24h).reduce((a, b) => a + b, 0);

  async function handleExportGst() {
    setExporting(true);
    try {
      await downloadGstCsv();
      toast.success("Downloaded GST summary CSV");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to export GST CSV");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div class="grid gap-6">
      <Show when={jobs().stuck_count > 0 || yt().warning || failures().failed_publishes_count > 0}>
        <Alert class="border-wait/50 bg-wait/10 text-foreground">
          <AlertTriangle class="size-4 text-wait" aria-hidden="true" />
          <AlertTitle>Attention needed</AlertTitle>
          <AlertDescription class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <Show when={jobs().stuck_count > 0}><span>{jobs().stuck_count} stuck generation job(s) detected.</span></Show>
            <Show when={failures().failed_publishes_count > 0}><span>{failures().failed_publishes_count} failed publish(es) in DLQ.</span></Show>
            <Show when={yt().warning}><span>YouTube daily quota at {yt().utilization_pct}% ({yt().units_used}/{yt().daily_limit} units).</span></Show>
            <Button type="button" variant="link" size="sm" class="h-auto p-0 text-xs" onClick={() => props.onJumpTab("operations")}>
              Open Jobs & DLQ
            </Button>
          </AlertDescription>
        </Alert>
      </Show>

      {/* Top KPI Grid */}
      <section aria-label="Key metrics" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader class="pb-2">
            <CardDescription class="flex items-center justify-between font-mono text-xs uppercase tracking-wider">
              <span>Live MRR</span>
              <IndianRupee class="size-3.5 text-primary" aria-hidden="true" />
            </CardDescription>
            <CardTitle class="text-2xl font-semibold tabular-nums">{inr(revenue().mrr_inr)}</CardTitle>
          </CardHeader>
          <CardContent class="text-xs text-muted-foreground tabular-nums">
            ARR {inr(revenue().arr_inr)} · {revenue().active_subscribers} active paid
          </CardContent>
        </Card>

        <Card>
          <CardHeader class="pb-2">
            <CardDescription class="flex items-center justify-between font-mono text-xs uppercase tracking-wider">
              <span>Tenants</span>
              <Users class="size-3.5 text-primary" aria-hidden="true" />
            </CardDescription>
            <CardTitle class="text-2xl font-semibold tabular-nums">{revenue().total_tenants}</CardTitle>
          </CardHeader>
          <CardContent class="text-xs text-muted-foreground tabular-nums">
            {revenue().total_users} total accounts (incl. operators)
          </CardContent>
        </Card>

        <Card>
          <CardHeader class="pb-2">
            <CardDescription class="flex items-center justify-between font-mono text-xs uppercase tracking-wider">
              <span>24h Generation</span>
              <Zap class="size-3.5 text-primary" aria-hidden="true" />
            </CardDescription>
            <CardTitle class="text-2xl font-semibold tabular-nums">{totalJobs24h()}</CardTitle>
          </CardHeader>
          <CardContent class="flex flex-wrap items-center gap-2 text-xs tabular-nums">
            <span class="text-ok">{jobs().counts_24h.succeeded ?? 0} ok</span>
            <span class="text-muted-foreground">·</span>
            <span class={cn(jobs().counts_24h.failed ? "text-bad" : "text-muted-foreground")}>
              {jobs().counts_24h.failed ?? 0} failed
            </span>
            <span class="text-muted-foreground">·</span>
            <span class={cn(jobs().stuck_count ? "text-wait font-medium" : "text-muted-foreground")}>
              {jobs().stuck_count} stuck
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardHeader class="pb-2">
            <CardDescription class="flex items-center justify-between font-mono text-xs uppercase tracking-wider">
              <span>YouTube Quota</span>
              <Radio class="size-3.5 text-primary" aria-hidden="true" />
            </CardDescription>
            <CardTitle class="text-2xl font-semibold tabular-nums">{yt().utilization_pct}%</CardTitle>
          </CardHeader>
          <CardContent class="grid gap-1.5">
            <div class="h-1.5 w-full overflow-hidden rounded-full bg-sunken">
              <div
                class={cn("h-full transition-all", yt().warning ? "bg-wait" : "bg-primary")}
                style={{ width: `${Math.min(100, yt().utilization_pct)}%` }}
              />
            </div>
            <p class="text-xs text-muted-foreground tabular-nums">
              {yt().units_used.toLocaleString()} / {yt().daily_limit.toLocaleString()} units ({yt().uploads_today} uploads today)
            </p>
          </CardContent>
        </Card>
      </section>

      <div class="grid gap-4 lg:grid-cols-2">
        {/* Subscribers by Tier */}
        <Card>
          <CardHeader>
            <CardTitle class="flex items-center gap-2 text-base">
              <Layers class="size-4 text-primary" aria-hidden="true" />
              Subscribers by Tier
            </CardTitle>
            <CardDescription>Active and trialing plans contributing to MRR.</CardDescription>
          </CardHeader>
          <CardContent class="grid gap-2.5">
            <For each={revenue().by_tier}>
              {(t) => (
                <div class="flex items-center justify-between border-b border-border/60 pb-2 text-sm last:border-b-0 last:pb-0">
                  <div class="flex items-center gap-2">
                    <span class="font-medium">{t.name}</span>
                    <Badge variant="outline" class="font-mono text-[11px] tabular-nums">
                      {t.count}
                    </Badge>
                  </div>
                  <span class="font-mono text-sm tabular-nums text-muted-foreground">{inr(t.mrr_inr)}/mo</span>
                </div>
              )}
            </For>
          </CardContent>
        </Card>

        {/* GST Compliance Ledger */}
        <Card>
          <CardHeader class="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle class="text-base">GST Tax Ledger (Monthly Run-Rate)</CardTitle>
              <CardDescription>CGST/SGST (intra-state), IGST (inter-state), and 0% exports.</CardDescription>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={handleExportGst} disabled={exporting()} class="gap-1.5">
              <Show when={exporting()} fallback={<Download class="size-3.5" />}>
                <RefreshCw class="size-3.5 animate-spin" />
              </Show>
              Export CSV
            </Button>
          </CardHeader>
          <CardContent class="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div class="rounded-md border bg-sunken p-3">
              <p class="font-mono text-[11px] uppercase text-muted-foreground">Taxable Base</p>
              <p class="mt-1 font-mono font-semibold tabular-nums">{inr(revenue().gst_summary.taxable_inr)}</p>
            </div>
            <div class="rounded-md border bg-sunken p-3">
              <p class="font-mono text-[11px] uppercase text-muted-foreground">CGST + SGST</p>
              <p class="mt-1 font-mono font-semibold tabular-nums">
                {inr(revenue().gst_summary.cgst_inr + revenue().gst_summary.sgst_inr)}
              </p>
            </div>
            <div class="rounded-md border bg-sunken p-3">
              <p class="font-mono text-[11px] uppercase text-muted-foreground">IGST (18%)</p>
              <p class="mt-1 font-mono font-semibold tabular-nums">{inr(revenue().gst_summary.igst_inr)}</p>
            </div>
            <div class="rounded-md border bg-sunken p-3">
              <p class="font-mono text-[11px] uppercase text-muted-foreground">0% Exports</p>
              <p class="mt-1 font-mono font-semibold tabular-nums">{inr(revenue().gst_summary.export_inr)}</p>
            </div>
            <div class="rounded-md border bg-sunken p-3 sm:col-span-2">
              <p class="font-mono text-[11px] uppercase text-muted-foreground">Total Output GST</p>
              <p class="mt-1 font-mono font-semibold tabular-nums text-primary">{inr(revenue().gst_summary.total_tax_inr)}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* OAuth & Channel Health */}
      <Card>
        <CardHeader>
          <CardTitle class="text-base">Channel & OAuth Health</CardTitle>
          <CardDescription>Connected tenant credentials and DLQ token alerts.</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-3 sm:grid-cols-4">
          <div class="rounded-md border p-3">
            <p class="font-mono text-[11px] uppercase text-muted-foreground">Instagram Tokens</p>
            <p class="mt-1 text-lg font-semibold tabular-nums">{oauth().ig_connected_tenants}</p>
            <p class="text-xs text-muted-foreground">
              {oauth().ig_needs_reauth_posts > 0 ? `${oauth().ig_needs_reauth_posts} post(s) hit Error 190` : "No Error 190 alerts"}
            </p>
          </div>
          <div class="rounded-md border p-3">
            <p class="font-mono text-[11px] uppercase text-muted-foreground">YouTube Tokens</p>
            <p class="mt-1 text-lg font-semibold tabular-nums">{oauth().yt_connected_tenants}</p>
            <p class="text-xs text-muted-foreground">
              {failures().yt_quota_errors_count > 0 ? `${failures().yt_quota_errors_count} quota error(s)` : "Within daily quota"}
            </p>
          </div>
          <div class="rounded-md border p-3">
            <p class="font-mono text-[11px] uppercase text-muted-foreground">Telegram Linked</p>
            <p class="mt-1 text-lg font-semibold tabular-nums">{oauth().tg_connected_tenants}</p>
            <p class="text-xs text-muted-foreground">Active approval chats</p>
          </div>
          <div class="rounded-md border p-3">
            <p class="font-mono text-[11px] uppercase text-muted-foreground">7d Job Reliability</p>
            <p class="mt-1 flex items-center gap-1.5 text-lg font-semibold tabular-nums">
              <CheckCircle2 class="size-4 text-ok" aria-hidden="true" />
              {jobs().counts_7d.succeeded ?? 0} / {Object.values(jobs().counts_7d).reduce((a, b) => a + b, 0)}
            </p>
            <p class="text-xs text-muted-foreground">Succeeded in last 7 days</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
