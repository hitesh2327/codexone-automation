import { createSignal, createEffect, onCleanup } from "solid-js";

import { api, ApiError } from "./api";
import { type Overview, WORKSPACE_KEY } from "./dashboard-format";

export * from "./dashboard-format";

export type Workspace = "live" | "demo";
export const REFRESH_MS = 60_000;

export const getOverview = (range: 30 | 90, workspace: Workspace, signal?: AbortSignal) =>
  api<Overview>(`/api/dashboard/overview?range=${range}&workspace=${workspace}`, { signal });

export const storedWorkspace = (): string | null => {
  try { return sessionStorage.getItem(WORKSPACE_KEY); } catch { return null; }
};
export const storeWorkspace = (w: Workspace) => {
  try { if (w === "demo") sessionStorage.setItem(WORKSPACE_KEY, "demo"); else sessionStorage.removeItem(WORKSPACE_KEY); } catch { /* private mode */ }
};

/**
 * One aggregate request per load; refreshes every minute while the tab is visible (and once when it
 * becomes visible again after a minute away). On failure the last good data stays on screen (`stale`).
 */
export function useOverview(
  range: () => (30 | 90),
  workspace: () => Workspace,
  onDemoOff: () => void
) {
  const [data, setData] = createSignal<Overview | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [fetchedAt, setFetchedAt] = createSignal<number | null>(null);
  const [loading, setLoading] = createSignal(true);

  let abort: AbortController | null = null;
  let last = 0;

  const load = async () => {
    abort?.abort();
    const ctrl = new AbortController();
    abort = ctrl;
    setLoading(true);
    const r = typeof range === "function" ? range() : range;
    const w = typeof workspace === "function" ? workspace() : workspace;
    try {
      const res = await getOverview(r, w, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setData(res);
      setFetchedAt(Date.now());
      last = Date.now();
      setError(null);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      if (e instanceof ApiError && e.status === 404 && w === "demo") { onDemoOff(); return; }
      setError(e instanceof ApiError ? e.message : "Couldn't load the dashboard.");
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  };

  createEffect(() => {
    // track changes to range and workspace
    if (typeof range === "function") range();
    if (typeof workspace === "function") workspace();
    void load();
  });

  onCleanup(() => {
    abort?.abort();
  });

  const tick = setInterval(() => { if (!document.hidden) void load(); }, REFRESH_MS);
  const onVisible = () => { if (!document.hidden && Date.now() - last > REFRESH_MS) void load(); };
  document.addEventListener("visibilitychange", onVisible);

  onCleanup(() => {
    clearInterval(tick);
    document.removeEventListener("visibilitychange", onVisible);
  });

  const currentWorkspace = () => (typeof workspace === "function" ? workspace() : workspace);
  const shown = () => {
    const d = data();
    return d && d.workspace === currentWorkspace() ? d : null;
  };

  return {
    data: shown,
    error,
    loading,
    fetchedAt,
    stale: () => !!error() && !!shown(),
    reload: load,
  };
}
