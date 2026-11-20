import { createEffect, createSignal, For, Show } from "solid-js";
import { A } from "@solidjs/router";
import { Loader2, Lock, Pencil } from "lucide-solid";
import { toast } from "solid-sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";

export type BillingDetails = { name: string; country: string | null; state: string | null; gstin: string | null; complete: boolean };

type Tax = { name: string; rate: number; amount: number };
type Line = { label: string; from: number; to: number; amount: number };
export type Quote = {
  kind: "new" | "upgrade" | "downgrade" | "resume";
  plan: string; plan_name: string; interval: "month" | "year"; quote_at: number; currency: string;
  lines: Line[]; taxable: number; taxes: Tax[]; total_now: number;
  effective_at: number; renews_at: number; renewal_total: number; renewal_taxes: Tax[]; gst_rate: number;
};
type Checkout = { mode: "razorpay"; key_id: string; subscription_id: string; kind: string; plan: string;
  total_now: number; email: string; name: string };
type RazorpaySuccess = { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string };

declare global {
  interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void } }
}

const COUNTRIES: [string, string][] = [
  ["IN", "India"], ["US", "United States"], ["GB", "United Kingdom"], ["CA", "Canada"], ["AU", "Australia"],
  ["AE", "United Arab Emirates"], ["SG", "Singapore"], ["DE", "Germany"], ["FR", "France"], ["NL", "Netherlands"],
  ["ZZ", "Another country"],
];

/** Downgrades and resuming a cancelled plan start when the paid period ends; nothing is charged today. */
function isScheduled(q: Quote): boolean {
  return q.kind === "downgrade" || q.kind === "resume";
}

export function rupees(paise: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(paise / 100);
}

function day(ts: number): string {
  return new Date(ts * 1000).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
}

/** Razorpay's checkout script, loaded once, the first time someone pays. */
function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't load the payment window. Check your connection and try again."));
    document.body.appendChild(s);
  });
}

function TaxRows(props: { taxes: Tax[] }) {
  return (
    <For each={props.taxes}>
      {(t) => (
        <div class="flex justify-between text-muted-foreground">
          <span>{t.name} {t.rate}%</span><span class="tabular-nums">{rupees(t.amount)}</span>
        </div>
      )}
    </For>
  );
}

/**
 * Review a plan change before paying: billing details (country, state, GSTIN decide the GST), an itemised
 * breakdown from the server's quote (prorated lines, taxable value, CGST/SGST or IGST, total due now), what the
 * renewal will cost, then Razorpay Checkout. Nothing is charged until the user confirms here and in Razorpay.
 */
export function PlanReviewDialog(props: {
  plan: { id: string; name: string } | null;
  interval: "month" | "year";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [step, setStep] = createSignal<"details" | "review">("review");
  const [details, setDetails] = createSignal<BillingDetails | null>(null);
  const [states, setStates] = createSignal<{ code: string; name: string }[]>([]);
  const [name, setName] = createSignal("");
  const [country, setCountry] = createSignal("IN");
  const [state, setState] = createSignal("");
  const [gstin, setGstin] = createSignal("");
  const [formError, setFormError] = createSignal<string | null>(null);
  const [quote, setQuote] = createSignal<Quote | null>(null);
  const [busy, setBusy] = createSignal(false);

  async function loadQuote() {
    if (!props.plan) return;
    setQuote(null);
    try {
      setQuote(await api<Quote>("/api/subscription/quote", { method: "POST", body: { plan_id: props.plan.id, interval: props.interval } }));
      setStep("review");
    } catch (err) {
      if (err instanceof ApiError && err.code === "billing_details_required") { setStep("details"); return; }
      toast.error(err instanceof ApiError ? err.message : "Couldn't price that plan. Try again.");
      props.onOpenChange(false);
    }
  }

  createEffect(() => {
    if (!props.open || !props.plan) return;
    setFormError(null);
    Promise.all([
      api<{ billing: BillingDetails }>("/api/subscription/status"),
      states().length ? Promise.resolve({ states: states() }) : api<{ states: { code: string; name: string }[] }>("/api/subscription/states"),
    ]).then(([st, sts]) => {
      setStates(sts.states);
      setDetails(st.billing);
      setName(st.billing.name || "");
      setCountry(st.billing.country || "IN");
      setState(st.billing.state || "");
      setGstin(st.billing.gstin || "");
      if (st.billing.complete) void loadQuote(); else setStep("details");
    }).catch(() => {
      toast.error("Couldn't load your billing details.");
      props.onOpenChange(false);
    });
  });

  async function saveDetails() {
    if (!country()) { setFormError("Choose your country."); return; }
    if (country() === "IN" && !state()) { setFormError("Choose your state. It decides how GST is split."); return; }
    setBusy(true);
    setFormError(null);
    try {
      const saved = await api<BillingDetails>("/api/subscription/billing-details", {
        method: "PUT",
        body: {
          name: name(),
          country: country(),
          state: country() === "IN" ? state() : null,
          gstin: country() === "IN" ? gstin().trim() || null : null,
        },
      });
      setDetails(saved);
      await loadQuote();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Couldn't save your details. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    const q = quote();
    if (!props.plan || !q) return;
    setBusy(true);
    try {
      const co = await api<Checkout>("/api/subscription/checkout", {
        method: "POST",
        body: { plan_id: props.plan.id, interval: props.interval, quote_at: q.quote_at, expected_total: q.total_now },
      });
      await loadRazorpay();
      if (!window.Razorpay) throw new Error("Couldn't load the payment window.");
      props.onOpenChange(false);
      new window.Razorpay({
        key: co.key_id,
        subscription_id: co.subscription_id,
        name: "Mintly",
        description: isScheduled(q) ? `${co.plan} from ${day(q.effective_at)}` : `${co.plan} plan`,
        prefill: { email: co.email, name: co.name },
        theme: { color: "#34E3A4" },
        handler: (resp: RazorpaySuccess) => {
          api<{ outcome: string }>("/api/subscription/verify", { method: "POST", body: resp })
            .then((v) => {
              toast.success(
                v.outcome === "scheduled"
                  ? `Done. You move to ${co.plan} on ${day(q.effective_at)}.`
                  : v.outcome === "activated"
                  ? `You're on ${co.plan} now.`
                  : "Payment received. Your plan updates as soon as Razorpay confirms it."
              );
              props.onDone();
            })
            .catch(() => toast.error("Couldn't confirm the payment. Refresh in a minute to check your plan."));
        },
        modal: { ondismiss: () => toast.info("Payment cancelled. Nothing was charged and your plan didn't change.") },
      }).open();
    } catch (err) {
      if (err instanceof ApiError && (err.code === "quote_changed" || err.code === "quote_expired")) {
        toast.info(err.message);
        await loadQuote();
      } else {
        toast.error(err instanceof ApiError || err instanceof Error ? err.message : "Couldn't start the payment.");
      }
    } finally {
      setBusy(false);
    }
  }

  const per = () => (props.interval === "year" ? "year" : "month");
  const stateName = () => states().find((s) => s.code === details()?.state)?.name;
  const countryName = () => COUNTRIES.find(([c]) => c === details()?.country)?.[1] ?? details()?.country;

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{step() === "details" ? "Billing details" : "Review your plan"}</DialogTitle>
          <DialogDescription>
            {step() === "details"
              ? "Used for your GST invoice. Your state decides whether GST is split into CGST and SGST, or charged as IGST."
              : quote() && isScheduled(quote()!)
              ? `Your current plan stays until ${day(quote()!.effective_at)}, the end of the period you've paid for.`
              : "Check the amount before you pay. Nothing is charged until you confirm."}
          </DialogDescription>
        </DialogHeader>

        <Show when={step() === "details"}>
          <div class="grid gap-3">
            <label class="grid gap-1.5 text-xs text-muted-foreground">
              Name or business name
              <Input value={name()} onInput={(e) => setName(e.currentTarget.value)} placeholder="Your name or company" />
            </label>
            <label class="grid gap-1.5 text-xs text-muted-foreground">
              Country
              <select
                value={country()}
                onChange={(e) => setCountry(e.currentTarget.value)}
                class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <For each={COUNTRIES}>
                  {([c, n]) => <option value={c}>{n}</option>}
                </For>
              </select>
            </label>
            <Show when={country() === "IN"}>
              <label class="grid gap-1.5 text-xs text-muted-foreground">
                State
                <select
                  value={state()}
                  onChange={(e) => setState(e.currentTarget.value)}
                  class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">Choose your state</option>
                  <For each={states()}>
                    {(s) => <option value={s.code}>{s.name}</option>}
                  </For>
                </select>
              </label>
              <label class="grid gap-1.5 text-xs text-muted-foreground">
                GSTIN (optional, for businesses claiming input tax credit)
                <Input
                  value={gstin()}
                  onInput={(e) => setGstin(e.currentTarget.value.toUpperCase())}
                  placeholder="27ABCDE1234F1Z5"
                  maxLength={15}
                  class="font-mono"
                />
              </label>
            </Show>
            <Show when={country() !== "IN"}>
              <p class="text-xs text-muted-foreground">Customers outside India pay no GST.</p>
            </Show>
            {formError() && <p role="alert" class="text-xs text-bad">{formError()}</p>}
          </div>
        </Show>

        <Show when={step() === "review" && !quote()}>
          <div role="status" aria-label="Working out the price" class="grid gap-2.5">
            <Skeleton class="h-3 w-24" />
            <div class="flex justify-between gap-4"><Skeleton class="h-4 w-56" /><Skeleton class="h-4 w-20" /></div>
            <div class="flex justify-between gap-4"><Skeleton class="h-4 w-40" /><Skeleton class="h-4 w-16" /></div>
            <div class="flex justify-between gap-4 border-t border-border pt-2.5"><Skeleton class="h-5 w-28" /><Skeleton class="h-5 w-24" /></div>
            <Skeleton class="h-3 w-64" />
          </div>
        </Show>

        <Show when={step() === "review" && quote()}>
          {(q) => (
            <div class="grid gap-4 text-sm">
              {!isScheduled(q()) ? (
                <div class="grid gap-1.5">
                  <p class="text-xs text-muted-foreground">Charged today</p>
                  <For each={q().lines}>
                    {(l) => (
                      <div class="flex justify-between gap-4">
                        <span>{l.label} <span class="text-muted-foreground">({day(l.from)} – {day(l.to)})</span></span>
                        <span class={l.amount < 0 ? "tabular-nums text-ok" : "tabular-nums"}>{l.amount < 0 ? "−" : ""}{rupees(Math.abs(l.amount))}</span>
                      </div>
                    )}
                  </For>
                  {q().taxes.length > 0 && (
                    <div class="mt-1 flex justify-between border-t border-border pt-2"><span>Taxable value</span><span class="tabular-nums">{rupees(q().taxable)}</span></div>
                  )}
                  <TaxRows taxes={q().taxes} />
                  <div class="mt-1 flex justify-between border-t border-border pt-2 text-base font-semibold">
                    <span>Total due now</span><span class="tabular-nums">{rupees(q().total_now)}</span>
                  </div>
                </div>
              ) : (
                <div class="rounded-lg border border-border bg-raised/40 p-3">
                  <p><span class="font-semibold">{q().plan_name}</span> starts on {day(q().effective_at)}. <span class="font-semibold">Nothing is charged today.</span></p>
                  <p class="mt-1 text-xs text-muted-foreground">Razorpay asks you to approve the new plan now; banks may show a small verification charge that's refunded.</p>
                </div>
              )}
              <p class="text-xs text-muted-foreground">
                Then {rupees(q().renewal_total)} every {per()} from {day(q().renews_at)}
                {q().renewal_taxes.length > 0 ? ` (incl. ${q().gst_rate}% GST)` : ""}. Cancel anytime.
              </p>
              <div class="flex items-start justify-between gap-3 rounded-lg border border-border p-3 text-xs">
                <div class="grid gap-0.5">
                  <span class="text-muted-foreground">Billed to</span>
                  <span class="text-foreground">{details()?.name || "—"}</span>
                  <span class="text-muted-foreground">{[stateName(), countryName()].filter(Boolean).join(", ")}{details()?.gstin ? ` · GSTIN ${details()?.gstin}` : ""}</span>
                  {q().gst_rate === 0 && details()?.country !== "IN" && <span class="text-muted-foreground">No GST: billed as an export of services.</span>}
                </div>
                <button type="button" onClick={() => setStep("details")} class="flex items-center gap-1 text-primary hover:underline">
                  <Pencil class="size-3" aria-hidden />Edit
                </button>
              </div>
              <p class="flex items-center gap-2 text-xs text-muted-foreground">
                <Lock class="size-3.5 text-ok" aria-hidden />You'll pay in Razorpay's secure window: UPI, card or netbanking.
              </p>
              <p class="text-xs text-muted-foreground">
                Renews automatically until you cancel. By paying you agree to the{" "}
                <A href="/legal/terms" target="_blank" class="text-primary underline-offset-4 hover:underline">terms</A> and the{" "}
                <A href="/legal/refunds" target="_blank" class="text-primary underline-offset-4 hover:underline">refund and cancellation policy</A>.
              </p>
            </div>
          )}
        </Show>

        <DialogFooter>
          <Button variant="ghost" onClick={() => props.onOpenChange(false)} disabled={busy()}>Cancel</Button>
          {step() === "details" ? (
            <Button onClick={saveDetails} disabled={busy()}>{busy() ? <Loader2 class="size-4 animate-spin" /> : "Continue"}</Button>
          ) : (
            <Button onClick={pay} disabled={busy() || !quote()}>
              {busy() ? <Loader2 class="size-4 animate-spin" /> : !quote() ? "Pay"
                : isScheduled(quote()!) ? "Approve and schedule" : `Pay ${rupees(quote()!.total_now)}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
