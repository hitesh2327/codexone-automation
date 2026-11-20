import { createSignal, onMount, lazy, Suspense } from "solid-js";
import { Router, Route, Navigate } from "@solidjs/router";

import { AuthProvider, RequireAdmin, RequireAuth } from "@/lib/auth";
import { applyBrand, type Brand } from "@/lib/brand";
import { Toaster } from "@/components/ui/sonner";
import Login from "@/pages/Login";
import Signup from "@/pages/Signup";
import Generate from "@/pages/Generate";
import Logs from "@/pages/Logs";
import Posts from "@/pages/Posts";
import Profile from "@/pages/Profile";
import Recover from "@/pages/Recover";
import Subscription from "@/pages/Subscription";
import LegalPage from "@/pages/Legal";
import DeletionStatus from "@/pages/DeletionStatus";

const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Config = lazy(() => import("@/pages/Config"));
const ConfigGuide = lazy(() => import("@/pages/ConfigGuide"));
const Admin = lazy(() => import("@/pages/Admin"));

export default function App() {
  const [brand, setBrand] = createSignal<Brand | null>(null);

  onMount(() => {
    applyBrand().then(setBrand);
  });

  return (
    <Router
      root={(props) => (
        <AuthProvider>
          {props.children}
          <Toaster position="top-center" />
        </AuthProvider>
      )}
    >
      <Route path="/login" component={() => <Login brand={brand()} />} />
      <Route path="/signup" component={() => <Signup brand={brand()} />} />
      <Route path="/forgot-password" component={() => <Recover brand={brand()} />} />
      <Route path="/legal" component={() => <Navigate href="/legal/terms" />} />
      <Route path="/legal/deletion-status" component={DeletionStatus} />
      <Route path="/legal/:slug" component={LegalPage} />
      <Route path="/profile" component={() => <RequireAuth><Profile /></RequireAuth>} />
      <Route path="/subscription" component={() => <RequireAuth><Subscription /></RequireAuth>} />
      <Route path="/dashboard" component={() => <RequireAuth><Suspense fallback={null}><Dashboard /></Suspense></RequireAuth>} />
      <Route path="/posts" component={() => <RequireAuth><Posts /></RequireAuth>} />
      <Route path="/generate" component={() => <RequireAuth><Generate /></RequireAuth>} />
      <Route path="/logs" component={() => <RequireAuth><Logs /></RequireAuth>} />
      <Route path="/config" component={() => <RequireAuth><Suspense fallback={null}><Config /></Suspense></RequireAuth>} />
      <Route path="/config/guide/:topic?" component={() => <RequireAuth><Suspense fallback={null}><ConfigGuide /></Suspense></RequireAuth>} />
      <Route path="/admin" component={() => <RequireAdmin><Suspense fallback={null}><Admin /></Suspense></RequireAdmin>} />
      <Route path="*param" component={() => <Navigate href="/dashboard" />} />
    </Router>
  );
}
