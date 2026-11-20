import { createSignal } from "solid-js";

/**
 * Appearance: Light (default), Dark, or System (follows the device, live). The choice is kept in this browser
 * (localStorage) and applied as `.dark` on <html>; index.html applies it before first paint so there is no flash.
 * Keep THEME_KEY and the logic in sync with the inline script in index.html.
 */
export type ThemePref = "light" | "dark" | "system";
export const THEME_KEY = "mintly-theme";
const EVENT = "mintly-theme-change";
const PAGE_BG = { light: "#F6F7F9", dark: "#0D1117" } as const;

const darkQuery = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null);

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "dark" || v === "system" || v === "light" ? v : "light";
  } catch {
    return "light";
  }
}

export function resolveTheme(pref: ThemePref): "light" | "dark" {
  return pref === "system" ? (darkQuery()?.matches ? "dark" : "light") : pref;
}

export function applyTheme(pref: ThemePref = getThemePref()): void {
  const resolvedVal = resolveTheme(pref);
  const root = document.documentElement;
  root.classList.toggle("dark", resolvedVal === "dark");
  root.style.colorScheme = resolvedVal;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAGE_BG[resolvedVal]);
}

export function setThemePref(prefVal: ThemePref): void {
  try {
    localStorage.setItem(THEME_KEY, prefVal);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
  applyTheme(prefVal);
  window.dispatchEvent(new CustomEvent(EVENT));
}

// Global reactive signals for fine-grained reactivity without VDOM
const [pref, setPrefSignal] = createSignal<ThemePref>(getThemePref());
const [resolved, setResolvedSignal] = createSignal<"light" | "dark">(resolveTheme(getThemePref()));

if (typeof window !== "undefined") {
  const sync = () => {
    const p = getThemePref();
    setPrefSignal(p);
    setResolvedSignal(resolveTheme(p));
  };
  window.addEventListener(EVENT, sync);
  const mq = darkQuery();
  mq?.addEventListener("change", sync);
}

/** The current preference and its resolved theme as reactive Solid signals. */
export function useTheme() {
  return {
    pref,
    resolved,
    setPref: (p: ThemePref) => setThemePref(p),
  };
}
