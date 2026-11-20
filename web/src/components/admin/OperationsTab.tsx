import { createSignal, onMount, For, Show } from "solid-js";
import { AlertCircle, RefreshCw, RotateCcw, Wrench } from "lucide-solid";
import { toast } from "solid-sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  listAdminJobs,
  listFailures,
  reconcileJobs,
  retryFailures,
  type AdminJob,
  type FailureEntry,
  type FailureGroup,
} from "@/lib/admin";
import { cn } from "@/lib/utils";

export function OperationsTab(props: { onMutated: () => void }) {
  const [jobs, setJobs] = createSignal<AdminJob[]>([]);
  const [stuckCount, setStuckCount] = createSignal(0);
  const [stuckOnly, setStuckOnly] = createSignal(false);
  const [failures, setFailures] = createSignal<FailureEntry[]>([]);
  const [groups, setGroups] = createSignal<FailureGroup[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [busy, setBusy] = createSignal(false);

  const load = async () => {
    setLoading(true);
    try {
      const [jRes, fRes] = await Promise.all([listAdminJobs(stuckOnly()), listFailures()]);
      setJobs(jRes.jobs);
      setStuckCount(jRes.stuck_count);
      setFailures(fRes.failures);
      setGroups(fRes.groups);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load operations data");
    } finally {
      setLoading(false);
    }
  };

  onMount(() => {
    load();
  });

  async function handleReconcile() {
    setBusy(true);
    try {
      const res = await reconcileJobs();
      toast.success(`Checked ${res.checked} active job(s): ${res.reconciled.length} reconciled, ${res.released.length} released.`);
      await load();
      props.onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reconcile failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleRetry(payload: { post_ids?: string[]; signature?: string }) {
    setBusy(true);
    try {
      const res = await retryFailures(payload);
      toast.success(`Queued ${res.count} failed post(s) back to approved for retry.`);
      await load();
      props.onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Retry failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="grid gap-6">
      {/* Dead-Letter Queue (Failures) */}
      <Card>
        <CardHeader class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle class="flex items-center gap-2 text-base">
              <AlertCircle class="size-4 text-bad" />
              Failed Publish Dead-Letter Queue ({failures().length})
            </CardTitle>
            <CardDescription>Cross-tenant failed publishes grouped by error signature.</CardDescription>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={load} disabled={loading()} class="gap-1.5">
            <RefreshCw class={cn("size-3.5", loading() && "animate-spin")} />
            Refresh
          </Button>
        </CardHeader>

        <CardContent class="grid gap-4">
          <Show when={groups().length > 0}>
            <div class="flex flex-wrap gap-2">
              <For each={groups()}>
                {(g) => (
                  <div class="flex items-center gap-2 rounded-md border bg-sunken px-3 py-1.5 text-xs">
                    <span class="font-mono font-semibold text-bad">{g.signature}</span>
                    <Badge variant="outline" class="font-mono tabular-nums">{g.count}</Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy()}
                      onClick={() => handleRetry({ signature: g.signature })}
                      class="h-6 gap-1 px-2 text-[11px]"
                    >
                      <RotateCcw class="size-3" />
                      Bulk Retry
                    </Button>
                  </div>
                )}
              </For>
            </div>
          </Show>

          <Show
            when={failures().length > 0}
            fallback={<p class="py-6 text-center text-sm text-muted-foreground">Dead-letter queue is empty. All publishes are healthy.</p>}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Post</TableHead>
                  <TableHead>Tenant</TableHead>
                  <TableHead>Signature</TableHead>
                  <TableHead>Error</TableHead>
                  <TableHead class="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <For each={failures()}>
                  {(f) => (
                    <TableRow>
                      <TableCell>
                        <div class="grid">
                          <span class="max-w-xs truncate font-medium">{f.topic}</span>
                          <span class="font-mono text-xs text-muted-foreground">{f.id} · {f.kind}</span>
                        </div>
                      </TableCell>
                      <TableCell class="font-mono text-xs">{f.username || f.email || `user#${f.user_id}`}</TableCell>
                      <TableCell>
                        <Badge variant="outline" class="border-bad/40 font-mono text-[11px] text-bad">{f.signature}</Badge>
                      </TableCell>
                      <TableCell class="max-w-sm truncate text-xs text-muted-foreground">{f.error || "—"}</TableCell>
                      <TableCell class="text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy()}
                          onClick={() => handleRetry({ post_ids: [f.id] })}
                          class="h-7 gap-1 px-2.5 text-xs"
                        >
                          <RotateCcw class="size-3" />
                          Retry
                        </Button>
                      </TableCell>
                    </TableRow>
                  )}
                </For>
              </TableBody>
            </Table>
          </Show>
        </CardContent>
      </Card>

      {/* Generation Jobs Queue */}
      <Card>
        <CardHeader class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle class="text-base">Generation Jobs ({jobs().length})</CardTitle>
            <CardDescription>
              {stuckCount() > 0 ? `${stuckCount()} stuck job(s) exceeding >35m running or >10m queued.` : "No stuck generation jobs detected."}
            </CardDescription>
          </div>
          <div class="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={stuckOnly() ? "default" : "outline"}
              onClick={() => {
                setStuckOnly((v) => !v);
                load();
              }}
            >
              Stuck only ({stuckCount()})
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy()}
              onClick={handleReconcile}
              class="gap-1.5"
            >
              <Wrench class="size-3.5" />
              Reconcile Stuck Jobs
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <Show
            when={jobs().length > 0}
            fallback={<p class="py-6 text-center text-sm text-muted-foreground">No generation jobs matching the current filter.</p>}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Job ID</TableHead>
                  <TableHead>Tenant</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Phase / Reason</TableHead>
                  <TableHead>Duration</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <For each={jobs()}>
                  {(j) => (
                    <TableRow>
                      <TableCell class="font-mono text-xs">
                        {j.id}
                        <Show when={j.is_stuck}>
                          <Badge variant="outline" class="ml-2 border-wait/50 bg-wait/10 text-[10px] text-wait">STUCK</Badge>
                        </Show>
                      </TableCell>
                      <TableCell class="font-mono text-xs">{j.username || j.email || `user#${j.user_id}`}</TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          class={cn(
                            "capitalize",
                            j.status === "succeeded" && "border-ok/40 text-ok",
                            j.status === "failed" && "border-bad/40 text-bad",
                            (j.status === "running" || j.status === "queued") && "border-go/40 text-go",
                          )}
                        >
                          {j.status}
                        </Badge>
                      </TableCell>
                      <TableCell class="max-w-xs truncate text-xs text-muted-foreground">
                        {j.phase || j.failure_reason || j.message || "—"}
                      </TableCell>
                      <TableCell class="font-mono text-xs tabular-nums">
                        {j.duration_sec != null ? `${Math.round(j.duration_sec / 60)}m ${j.duration_sec % 60}s` : "—"}
                      </TableCell>
                    </TableRow>
                  )}
                </For>
              </TableBody>
            </Table>
          </Show>
        </CardContent>
      </Card>
    </div>
  );
}
