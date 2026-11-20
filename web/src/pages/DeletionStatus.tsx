import { createEffect, createSignal, Show } from "solid-js";
import { useSearchParams, A } from "@solidjs/router";
import { CheckCircle2, AlertCircle, Clock, ShieldCheck, Search, ArrowLeft } from "lucide-solid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface DeletionStatusData {
  confirmation_code: string;
  status: "pending" | "completed" | "failed";
  platform: string;
  created_at: string | null;
  completed_at: string | null;
  message: string;
}

export default function DeletionStatus() {
  const [searchParams, setSearchParams] = useSearchParams();
  const codeParam = () => (Array.isArray(searchParams.code) ? searchParams.code[0] : searchParams.code) || "";
  const [code, setCode] = createSignal<string>(codeParam());
  const [data, setData] = createSignal<DeletionStatusData | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const fetchStatus = async (lookupCode: string) => {
    if (!lookupCode.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/webhooks/meta/deletion-status?code=${encodeURIComponent(lookupCode.trim())}`);
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error("Confirmation code not found. Please verify the code and try again.");
        }
        throw new Error(`Failed to fetch status (${res.status})`);
      }
      const json = await res.json();
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load deletion status");
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  createEffect(() => {
    const cp = codeParam();
    if (cp) {
      setCode(cp);
      fetchStatus(cp);
    }
  });

  const handleSearch = (e: SubmitEvent) => {
    e.preventDefault();
    const c = code().trim();
    if (c) {
      setSearchParams({ code: c });
      fetchStatus(c);
    }
  };

  return (
    <div class="min-h-screen bg-background text-foreground flex flex-col justify-between py-12 px-4 sm:px-6 lg:px-8">
      <div class="max-w-xl mx-auto w-full space-y-8">
        <div class="flex items-center justify-between">
          <A href="/" class="inline-flex items-center text-xs font-mono text-muted-foreground hover:text-foreground">
            <ArrowLeft class="size-3.5 mr-1" /> Back to Dashboard
          </A>
          <div class="inline-flex items-center gap-1.5 text-xs font-mono text-muted-foreground">
            <ShieldCheck class="size-4 text-primary" /> Meta Compliance
          </div>
        </div>

        <div class="text-center space-y-2">
          <h1 class="text-2xl sm:text-3xl font-heading font-bold tracking-tight">Data Deletion Status</h1>
          <p class="text-sm text-muted-foreground">
            Verify the compliance and deletion status of your Instagram & Meta account data.
          </p>
        </div>

        <form onSubmit={handleSearch} class="flex gap-2">
          <Input
            value={code()}
            onInput={(e) => setCode(e.currentTarget.value)}
            placeholder="Enter confirmation code (e.g. del_meta_...)"
            class="font-mono text-xs"
          />
          <Button type="submit" disabled={loading() || !code().trim()} size="sm">
            <Search class="size-3.5 mr-1.5" /> Verify
          </Button>
        </form>

        <Show when={loading()}>
          <div class="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground animate-pulse">
            Checking deletion certificate...
          </div>
        </Show>

        <Show when={error()}>
          <div class="rounded-xl border border-destructive/30 bg-destructive/10 p-5 text-sm text-destructive flex items-start gap-3">
            <AlertCircle class="size-5 shrink-0 mt-0.5" />
            <div>
              <p class="font-semibold">Certificate Not Found</p>
              <p class="text-xs text-muted-foreground mt-1">{error()}</p>
            </div>
          </div>
        </Show>

        <Show when={data()}>
          {(d) => (
            <div class="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-6">
              <div class="flex items-center justify-between border-b border-border pb-4">
                <div>
                  <p class="text-xs font-mono text-muted-foreground uppercase tracking-wider">Status Certificate</p>
                  <p class="font-mono text-sm font-semibold mt-0.5">{d().confirmation_code}</p>
                </div>
                <div>
                  {d().status === "completed" && (
                    <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                      <CheckCircle2 class="size-3.5" /> Purged & Deleted
                    </span>
                  )}
                  {d().status === "pending" && (
                    <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-500 border border-amber-500/20">
                      <Clock class="size-3.5" /> Processing
                    </span>
                  )}
                  {d().status === "failed" && (
                    <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-rose-500/10 text-rose-500 border border-rose-500/20">
                      <AlertCircle class="size-3.5" /> Error
                    </span>
                  )}
                </div>
              </div>

              <div class="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p class="text-muted-foreground font-mono">Platform</p>
                  <p class="font-semibold capitalize mt-1">{d().platform}</p>
                </div>
                <div>
                  <p class="text-muted-foreground font-mono">Completed At</p>
                  <p class="font-semibold mt-1">
                    {d().completed_at ? new Date(d().completed_at!).toLocaleString() : "In progress"}
                  </p>
                </div>
              </div>

              <div class="rounded-lg bg-sunken/60 border border-border/50 p-4 text-xs text-muted-foreground space-y-1">
                <p class="font-semibold text-foreground">Compliance Confirmation</p>
                <p>{d().message}</p>
              </div>
            </div>
          )}
        </Show>
      </div>

      <div class="text-center text-xs text-muted-foreground pt-8">
        &copy; {new Date().getFullYear()} Mintly / CodexOne &middot; Meta Platform Terms Compliance Section 4.b
      </div>
    </div>
  );
}
