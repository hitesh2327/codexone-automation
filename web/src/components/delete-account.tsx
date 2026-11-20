import { createEffect, createSignal, For, onCleanup } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { LoaderCircle, Trash2 } from "lucide-solid";
import { toast } from "solid-sonner";

import { OtpInput } from "@/components/otp-input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Profile } from "@/lib/profile";

const GOES = [
  "Your profile, preferences and billing details",
  "Your Instagram, YouTube and Telegram connections",
  "Every post Mintly made for you, with its images and videos",
  "Your subscription, cancelled now with no refund for the time left",
];
const STAYS = [
  "Posts already published on Instagram or YouTube (delete them there)",
  "Payment records Razorpay must keep for tax law",
];

/**
 * Profile > Security: close the account and erase its data (DPDP right to erasure; Meta and YouTube deletion).
 * Proof first: the password, or an emailed code for accounts without one; then the word DELETE.
 */
export function DeleteAccount(props: { p: Profile }) {
  const [open, setOpen] = createSignal(false);
  return (
    <div class="mt-10 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
      <div>
        <p class="font-medium">Delete your account</p>
        <p class="text-sm text-muted-foreground">Erase your account and everything Mintly made for you. This can't be undone.</p>
      </div>
      <Button variant="outline" class="text-bad hover:text-bad" onClick={() => setOpen(true)}>
        <Trash2 class="size-4 mr-2" aria-hidden />Delete account
      </Button>
      <DeleteDialog p={props.p} open={open()} onOpenChange={setOpen} />
    </div>
  );
}

function DeleteDialog(props: { p: Profile; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = createSignal("");
  const [code, setCode] = createSignal("");
  const [sent, setSent] = createSignal(false);
  const [left, setLeft] = createSignal(0);
  const [typed, setTyped] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  createEffect(() => {
    if (!props.open) {
      setPassword("");
      setCode("");
      setTyped("");
      setError(null);
    }
  });

  createEffect(() => {
    if (left() <= 0) return;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    onCleanup(() => clearTimeout(t));
  });

  async function sendCode() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ cooldown?: number }>("/api/profile/delete/otp", { method: "POST" });
      setSent(true);
      setLeft(r.cooldown ?? 60);
      toast.success(`Code sent to ${props.p.email}`);
    } catch (x) {
      setError(x instanceof ApiError ? x.message : "Couldn't send the code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (props.p.has_password ? !password() : code().length < 6) {
      setError(props.p.has_password ? "Enter your password." : "Enter the 6-digit code from your email.");
      return;
    }
    if (typed().trim() !== "DELETE") {
      setError("Type DELETE to confirm.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api("/api/profile/delete", {
        method: "POST",
        body: {
          confirm: typed().trim(),
          ...(props.p.has_password ? { current_password: password() } : { code: code() }),
        },
      });
      await logout().catch(() => undefined);
      navigate("/login", { replace: true, state: { notice: "Your account and its data were deleted." } });
    } catch (x) {
      setError(x instanceof ApiError ? x.message : "Couldn't delete the account. Nothing was changed.");
      setBusy(false);
    }
  }

  return (
    <Dialog open={props.open} onOpenChange={(o) => !busy() && props.onOpenChange(o)}>
      <DialogContent class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogDescription>This is permanent and can't be undone.</DialogDescription>
        </DialogHeader>

        <div class="grid gap-4 text-sm">
          <div class="grid gap-1.5">
            <p class="label-mono">Deleted</p>
            <ul class="grid gap-1">
              <For each={GOES}>
                {(t) => (
                  <li class="flex gap-2">
                    <span aria-hidden class="mt-[0.55em] size-1.5 shrink-0 rounded-[1px] bg-bad" />
                    {t}
                  </li>
                )}
              </For>
            </ul>
          </div>
          <div class="grid gap-1.5">
            <p class="label-mono">Kept</p>
            <ul class="grid gap-1 text-muted-foreground">
              <For each={STAYS}>
                {(t) => (
                  <li class="flex gap-2">
                    <span aria-hidden class="mt-[0.55em] size-1.5 shrink-0 rounded-[1px] bg-muted-foreground/60" />
                    {t}
                  </li>
                )}
              </For>
            </ul>
          </div>

          {props.p.has_password ? (
            <label class="grid gap-1.5 text-xs text-muted-foreground">
              Your password
              <Input
                type="password"
                autocomplete="current-password"
                value={password()}
                onInput={(e) => setPassword(e.currentTarget.value)}
                disabled={busy()}
              />
            </label>
          ) : sent() ? (
            <div class="grid gap-2">
              <p class="text-xs text-muted-foreground">Enter the code we sent to {props.p.email}.</p>
              <OtpInput value={code()} onChange={setCode} disabled={busy()} label="Code to delete your account" />
              <button
                type="button"
                onClick={sendCode}
                disabled={busy() || left() > 0}
                class="justify-self-start text-xs text-primary underline-offset-4 hover:underline disabled:text-muted-foreground disabled:no-underline"
              >
                {left() > 0 ? `Send a new code in ${left()}s` : "Send a new code"}
              </button>
            </div>
          ) : (
            <div class="flex flex-wrap items-center justify-between gap-3">
              <p class="text-xs text-muted-foreground">You signed in with Google, so we'll email {props.p.email} a code to prove it's you.</p>
              <Button variant="outline" size="sm" onClick={sendCode} disabled={busy()}>Email me a code</Button>
            </div>
          )}

          <label class="grid gap-1.5 text-xs text-muted-foreground">
            Type DELETE to confirm
            <Input
              value={typed()}
              onInput={(e) => setTyped(e.currentTarget.value)}
              autocomplete="off"
              spellcheck={false}
              disabled={busy()}
              class="font-mono"
            />
          </label>
          {error() && <p role="alert" class="text-xs text-bad">{error()}</p>}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => props.onOpenChange(false)} disabled={busy()}>Keep my account</Button>
          <Button variant="destructive" onClick={remove} disabled={busy()}>
            {busy() ? <LoaderCircle class="size-4 animate-spin mr-2" /> : <Trash2 class="size-4 mr-2" aria-hidden />}Delete account
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
