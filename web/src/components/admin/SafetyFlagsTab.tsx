import { createSignal, For, onMount, Show } from "solid-js";
import { Flag, Plus, ShieldAlert, Trash2 } from "lucide-solid";
import { toast } from "solid-sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  deleteFlag,
  getSafety,
  listAudit,
  listFlags,
  updateSafety,
  upsertFlag,
  type AuditEvent,
  type FeatureFlag,
  type KillSwitches,
} from "@/lib/admin";
import { cn } from "@/lib/utils";

const SWITCH_META: { key: keyof Pick<KillSwitches, "generation" | "publishing" | "signups">; title: string; desc: string }[] = [
  { key: "generation", title: "Generation Kill-Switch", desc: "Halts all new /api/generate dispatches (HTTP 503)." },
  { key: "publishing", title: "Publishing Kill-Switch", desc: "Halts Instagram & YouTube publishing globally." },
  { key: "signups", title: "Signups Kill-Switch", desc: "Pauses new /api/auth/signup registrations (HTTP 503)." },
];

export function SafetyFlagsTab(props: { onMutated: () => void }) {
  const [switches, setSwitches] = createSignal<KillSwitches | null>(null);
  const [reason, setReason] = createSignal("");
  const [flags, setFlags] = createSignal<FeatureFlag[]>([]);
  const [draftPct, setDraftPct] = createSignal<Record<string, number>>({});
  const [audit, setAudit] = createSignal<AuditEvent[]>([]);
  const [newKey, setNewKey] = createSignal("");
  const [newDesc, setNewDesc] = createSignal("");
  const [busy, setBusy] = createSignal(false);

  const syncFlags = (nextFlags: FeatureFlag[]) => {
    setFlags(nextFlags);
    setDraftPct(Object.fromEntries(nextFlags.map((f) => [f.key, f.rollout_pct])));
  };

  async function load() {
    try {
      const [sRes, fRes, aRes] = await Promise.all([getSafety(), listFlags(), listAudit(30)]);
      setSwitches(sRes.kill_switches);
      setReason(sRes.kill_switches.reason || "");
      syncFlags(fRes.flags);
      setAudit(aRes.events);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load safety controls");
    }
  }

  onMount(() => {
    load();
  });

  async function toggleSwitch(key: "generation" | "publishing" | "signups") {
    const sw = switches();
    if (!sw) return;
    setBusy(true);
    try {
      const nextVal = !sw[key];
      const res = await updateSafety({ [key]: nextVal, reason: reason().trim() });
      setSwitches(res.kill_switches);
      toast.success(`${key} kill-switch ${nextVal ? "ACTIVATED" : "cleared"}`);
      await load();
      props.onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update kill-switch");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleFlag(f: FeatureFlag) {
    setBusy(true);
    try {
      const pct = Math.max(0, Math.min(100, Math.round(draftPct()[f.key] ?? f.rollout_pct)));
      const res = await upsertFlag({ ...f, enabled: !f.enabled, rollout_pct: pct });
      syncFlags(res.flags);
      toast.success(`${f.key} ${!f.enabled ? "enabled" : "disabled"}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update flag");
    } finally {
      setBusy(false);
    }
  }

  async function handleRolloutChange(f: FeatureFlag, pct: number) {
    setBusy(true);
    try {
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      const res = await upsertFlag({ ...f, rollout_pct: clamped });
      syncFlags(res.flags);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update rollout %");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddFlag(e: SubmitEvent) {
    e.preventDefault();
    const key = newKey().trim().toLowerCase();
    if (!/^[a-z0-9_.-]+$/.test(key)) {
      toast.error("Flag key must use lowercase letters, numbers, dots, dashes, or underscores.");
      return;
    }
    setBusy(true);
    try {
      const res = await upsertFlag({ key, enabled: false, rollout_pct: 0, description: newDesc().trim() });
      syncFlags(res.flags);
      setNewKey("");
      setNewDesc("");
      toast.success(`Added feature flag ${key}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create flag");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteFlag(key: string) {
    setBusy(true);
    try {
      const res = await deleteFlag(key);
      syncFlags(res.flags);
      toast.success(`Deleted ${key}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete flag");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="grid gap-6">
      {/* Kill Switches */}
      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2 text-base">
            <ShieldAlert class="size-4 text-bad" aria-hidden="true" />
            Emergency Circuit-Breaker Kill-Switches
          </CardTitle>
          <CardDescription>Immediately halts global subsystems (cached 30s, invalidated immediately on save).</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-4">
          <div class="grid gap-1.5 max-w-md">
            <Label for="ks-reason">Incident / Maintenance Reason</Label>
            <Input
              id="ks-reason"
              value={reason()}
              onInput={(e) => setReason(e.currentTarget.value)}
              placeholder="e.g. Upstream Gemini outage / bot signup spike"
            />
          </div>
          <div class="grid gap-3 md:grid-cols-3">
            <For each={SWITCH_META}>
              {(m) => {
                const tripped = () => Boolean(switches()?.[m.key]);
                return (
                  <div
                    class={cn(
                      "flex flex-col justify-between gap-3 rounded-lg border p-4 transition-colors",
                      tripped() ? "border-bad/60 bg-bad/10" : "bg-card",
                    )}
                  >
                    <div>
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-medium text-sm">{m.title}</span>
                        <Badge variant="outline" class={tripped() ? "border-bad text-bad font-mono" : "border-ok/40 text-ok font-mono"}>
                          {tripped() ? "TRIPPED" : "NORMAL"}
                        </Badge>
                      </div>
                      <p class="mt-1.5 text-xs text-muted-foreground">{m.desc}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={tripped() ? "outline" : "destructive"}
                      disabled={busy() || !switches()}
                      onClick={() => toggleSwitch(m.key)}
                    >
                      {tripped() ? "Resume Service" : "Trip Kill-Switch"}
                    </Button>
                  </div>
                );
              }}
            </For>
          </div>
        </CardContent>
      </Card>

      {/* Feature Flags */}
      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2 text-base">
            <Flag class="size-4 text-primary" aria-hidden="true" />
            Feature Flags & Rollouts
          </CardTitle>
          <CardDescription>DB-backed runtime toggles with percentage rollout control.</CardDescription>
        </CardHeader>
        <CardContent class="grid gap-4">
          <form onSubmit={handleAddFlag} class="flex flex-wrap items-end gap-2 rounded-md border bg-sunken p-3">
            <div class="grid gap-1">
              <Label for="flag-key" class="text-xs">Flag key</Label>
              <Input
                id="flag-key"
                value={newKey()}
                onInput={(e) => setNewKey(e.currentTarget.value)}
                placeholder="new_feature_beta"
                class="h-8 w-44 font-mono text-xs"
              />
            </div>
            <div class="grid flex-1 min-w-48 gap-1">
              <Label for="flag-desc" class="text-xs">Description</Label>
              <Input
                id="flag-desc"
                value={newDesc()}
                onInput={(e) => setNewDesc(e.currentTarget.value)}
                placeholder="Short description…"
                class="h-8 text-xs"
              />
            </div>
            <Button type="submit" size="sm" disabled={busy() || !newKey().trim()} class="h-8 gap-1">
              <Plus class="size-3.5" />
              Add Flag
            </Button>
          </form>

          <div class="grid gap-2">
            <For each={flags()}>
              {(f) => (
                <div class="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                      <span class="font-mono text-sm font-medium">{f.key}</span>
                      <Badge variant="outline" class={cn("font-mono text-[11px]", f.enabled ? "border-ok/40 text-ok" : "text-muted-foreground")}>
                        {f.enabled ? "ON" : "OFF"}
                      </Badge>
                    </div>
                    <p class="mt-0.5 text-xs text-muted-foreground">{f.description || "No description"}</p>
                  </div>
                  <div class="flex items-center gap-2">
                    <Label for={`pct-${f.key}`} class="font-mono text-xs text-muted-foreground">Rollout %</Label>
                    <Input
                      id={`pct-${f.key}`}
                      type="number"
                      min={0}
                      max={100}
                      value={draftPct()[f.key] ?? f.rollout_pct}
                      onInput={(e) => {
                        const val = Number(e.currentTarget.value);
                        if (!Number.isNaN(val)) setDraftPct((d) => ({ ...d, [f.key]: val }));
                      }}
                      onChange={() => {
                        const val = draftPct()[f.key] ?? f.rollout_pct;
                        if (val !== f.rollout_pct) void handleRolloutChange(f, val);
                      }}
                      class="h-8 w-20 font-mono text-xs tabular-nums"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant={f.enabled ? "outline" : "default"}
                      disabled={busy()}
                      onClick={() => handleToggleFlag(f)}
                      class="h-8 px-3 text-xs"
                    >
                      {f.enabled ? "Disable" : "Enable"}
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={busy()}
                      aria-label={`Delete flag ${f.key}`}
                      onClick={() => handleDeleteFlag(f.key)}
                      class="h-8 w-8 text-muted-foreground hover:text-bad"
                    >
                      <Trash2 class="size-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </For>
          </div>
        </CardContent>
      </Card>

      {/* Audit Trail */}
      <Card>
        <CardHeader>
          <CardTitle class="text-base">Operator Audit Trail</CardTitle>
          <CardDescription>Immutable ActivityLog record of admin mutations & support impersonations.</CardDescription>
        </CardHeader>
        <CardContent>
          <Show
            when={audit().length > 0}
            fallback={<p class="py-4 text-center text-sm text-muted-foreground">No admin audit events recorded yet.</p>}
          >
            <ul class="divide-y divide-border/60 text-xs">
              <For each={audit()}>
                {(ev) => (
                  <li class="flex flex-wrap items-baseline justify-between gap-2 py-2">
                    <div class="flex flex-wrap items-baseline gap-2">
                      <span class="font-mono text-primary">{ev.event}</span>
                      <span>{ev.message}</span>
                    </div>
                    <span class="font-mono text-muted-foreground tabular-nums">
                      {ev.actor || "system"} · {ev.created_at?.slice(0, 19).replace("T", " ")}
                    </span>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </CardContent>
      </Card>
    </div>
  );
}
