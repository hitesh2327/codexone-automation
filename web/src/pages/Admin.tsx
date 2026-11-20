import { createSignal, onMount, Show } from "solid-js";
import { RefreshCw } from "lucide-solid";
import { toast } from "solid-sonner";

import { OperationsTab } from "@/components/admin/OperationsTab";
import { OverviewTab } from "@/components/admin/OverviewTab";
import { SafetyFlagsTab } from "@/components/admin/SafetyFlagsTab";
import { TenantsTab } from "@/components/admin/TenantsTab";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getOverview, type AdminOverview } from "@/lib/admin";
import { cn } from "@/lib/utils";

export default function AdminPage() {
  const [tab, setTab] = createSignal("overview");
  const [overview, setOverview] = createSignal<AdminOverview | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      setOverview(await getOverview());
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load admin overview";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  onMount(() => {
    loadOverview();
  });

  const anyTripped = () => {
    const o = overview();
    return Boolean(
      o?.kill_switches.generation || o?.kill_switches.publishing || o?.kill_switches.signups
    );
  };

  return (
    <AppShell>
      <div class="mx-auto grid w-full max-w-6xl gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <PageHeader
          index="07"
          eyebrow="Operator console"
          title="Admin & Stakeholders"
          lead="Live MRR & GST ledger, tenant unit economics, queue reliability, and emergency kill-switches."
          meta={
            <Show when={anyTripped()}>
              <Badge variant="outline" class="border-bad bg-bad/10 font-mono text-xs text-bad">
                KILL-SWITCH ACTIVE
              </Badge>
            </Show>
          }
          actions={
            <Button type="button" variant="outline" size="sm" onClick={loadOverview} disabled={loading()} class="gap-1.5">
              <RefreshCw class={cn("size-3.5", loading() && "animate-spin")} />
              Refresh
            </Button>
          }
        />

        <Tabs value={tab()} onChange={setTab} class="grid gap-5">
          <TabsList class="w-full justify-start overflow-x-auto">
            <TabsTrigger value="overview">Overview & GST</TabsTrigger>
            <TabsTrigger value="tenants">Tenants & Economics</TabsTrigger>
            <TabsTrigger value="operations">
              Jobs & DLQ
              <Show when={((overview()?.failures.failed_publishes_count ?? 0) + (overview()?.jobs.stuck_count ?? 0)) > 0}>
                <Badge variant="outline" class="ml-1.5 border-bad/40 font-mono text-[10px] text-bad tabular-nums">
                  {(overview()?.failures.failed_publishes_count ?? 0) + (overview()?.jobs.stuck_count ?? 0)}
                </Badge>
              </Show>
            </TabsTrigger>
            <TabsTrigger value="safety">Safety & Flags</TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            <Show
              when={!loading() || overview()}
              fallback={
                <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Skeleton class="h-28 rounded-xl" />
                  <Skeleton class="h-28 rounded-xl" />
                  <Skeleton class="h-28 rounded-xl" />
                  <Skeleton class="h-28 rounded-xl" />
                </div>
              }
            >
              <Show
                when={!error() || overview()}
                fallback={
                  <div class="rounded-lg border border-bad/40 bg-bad/10 p-6 text-center text-sm">
                    <p class="font-medium text-bad">{error()}</p>
                    <Button type="button" variant="outline" size="sm" onClick={loadOverview} class="mt-3">
                      Retry
                    </Button>
                  </div>
                }
              >
                <Show when={overview()}>
                  {(o) => <OverviewTab data={o()} onJumpTab={setTab} />}
                </Show>
              </Show>
            </Show>
          </TabsContent>

          <TabsContent value="tenants">
            <TenantsTab onMutated={loadOverview} />
          </TabsContent>

          <TabsContent value="operations">
            <OperationsTab onMutated={loadOverview} />
          </TabsContent>

          <TabsContent value="safety">
            <SafetyFlagsTab onMutated={loadOverview} />
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}
