import { createContext, useContext, createSignal, onMount, type ParentProps, Show } from "solid-js";
import { Navigate } from "@solidjs/router";

import { api, ApiError, setCsrfToken } from "./api";

export type CategoryConfig = {
  name: string;
  description?: string;
  keywords?: string[];
  weight: number;
  prompt_style?: string;
};

export type TopicSourceConfig = {
  source_type: "rss" | "substack" | "reddit";
  locator: string;
  label?: string;
  category?: string;
  enabled?: boolean;
};

export type User = {
  id: number;
  username: string | null;
  email: string | null;
  name: string;
  csrf: string;
  has_password?: boolean;
  avatar_v?: number | null;
  config_completed?: boolean;
  role?: "admin" | "client" | "owner";
  subscription_tier?: string;
  subscription_status?: string;
  impersonated_by?: number | null;
  impersonation_read_only?: boolean;
  impersonation_expires_at?: string | null;
  impersonation_reason?: string | null;
  taste?: {
    niche?: string;
    tone?: string;
    content_type?: string;
    aesthetic?: string;
    template_style?: string;
    target_audience?: string;
    prompt_instructions?: string;
    categories?: (string | CategoryConfig)[];
    sources?: TopicSourceConfig[];
    default_targets?: string[];
    default_language?: "en" | "hi";
    default_post_format?: "carousel" | "image_reel";
    target_duration?: "16-20" | "20-25" | "25-30";
  };
  cadence?: {
    posts_per_day?: number;
    slots?: string[];
    schedule_mode?: "uniform" | "weekly" | "ai";
    weekly_slots?: Record<string, string[] | null>;
    ai_schedule?: Record<string, string[]>;
    ai_suggested_at?: string;
  };
};

export type AuthState = {
  user: () => User | null;
  loading: () => boolean;
  login: (username: string, password: string) => Promise<void>;
  signup: (data: { username: string; email: string; password: string; name?: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  applySessionUser: (u: User | null) => void;
  /** Merge fresh details (name, picture version...) into the signed-in user, e.g. after a profile edit. */
  patchUser: (p: Partial<User>) => void;
  /** Use a new CSRF token (the server issues one when the password changes and the session is renewed). */
  setCsrf: (token: string) => void;
};

const AuthContext = createContext<AuthState>();

export function AuthProvider(props: ParentProps) {
  const [user, setUser] = createSignal<User | null>(null);
  const [loading, setLoading] = createSignal(true);

  const accept = (u: User | null) => {
    setCsrfToken(u?.csrf ?? null);
    setUser(u);
  };

  const refreshUser = async () => {
    try {
      const u = await api<User>("/api/auth/me");
      accept(u);
      return u;
    } catch {
      accept(null);
      return null;
    }
  };

  onMount(() => {
    refreshUser().finally(() => setLoading(false));
  });

  const login = async (username: string, password: string) => {
    accept(await api<User>("/api/auth/login", { method: "POST", body: { username, password } }));
  };

  const signup = async (data: { username: string; email: string; password: string; name?: string }) => {
    accept(await api<User>("/api/auth/signup", { method: "POST", body: data }));
  };

  const logout = async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) throw e;
    }
    accept(null);
  };

  const patchUser = (p: Partial<User>) => setUser((u) => (u ? { ...u, ...p } : u));
  const setCsrf = (token: string) => {
    setCsrfToken(token);
    setUser((u) => (u ? { ...u, csrf: token } : u));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        signup,
        logout,
        refreshUser,
        applySessionUser: accept,
        patchUser,
        setCsrf,
      }}
    >
      {props.children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** Renders children only when signed in; otherwise redirects to /login. */
export function RequireAuth(props: ParentProps) {
  const auth = useAuth();
  return (
    <Show
      when={!auth.loading()}
      fallback={
        <div class="grid min-h-dvh place-items-center text-muted-foreground" role="status">
          Loading…
        </div>
      }
    >
      <Show when={auth.user()} fallback={<Navigate href="/login" />}>
        {props.children}
      </Show>
    </Show>
  );
}

/** Strict RBAC gate for /admin: redirects non-admin users cleanly to /dashboard. */
export function RequireAdmin(props: ParentProps) {
  const auth = useAuth();
  return (
    <Show
      when={!auth.loading()}
      fallback={
        <div class="grid min-h-dvh place-items-center text-muted-foreground" role="status">
          Loading…
        </div>
      }
    >
      <Show when={auth.user()} fallback={<Navigate href="/login" />}>
        <Show
          when={
            (auth.user()?.role === "owner" || auth.user()?.role === "admin") &&
            !auth.user()?.impersonated_by
          }
          fallback={<Navigate href="/dashboard" />}
        >
          {props.children}
        </Show>
      </Show>
    </Show>
  );
}
