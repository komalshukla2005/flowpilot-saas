"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  CreditCard,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmModal } from "@/components/ConfirmModal";
import { PlanBadge } from "@/components/ScoreVisuals";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { api } from "@/lib/api";
import { PLANS, PLAN_LIST, formatRelativeDate } from "@/lib/plans";
import type {
  BillingCheckoutResponse,
  PlanId,
  SubscriptionSummary,
} from "@/types";

interface RazorpayHandlerPayload {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window !== "undefined" && window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function BillingPage() {
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();

  const [summary, setSummary] = useState<SubscriptionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyPlan, setBusyPlan] = useState<PlanId | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [mockCheckout, setMockCheckout] =
    useState<BillingCheckoutResponse | null>(null);
  const [mockVerifying, setMockVerifying] = useState(false);
  const [paymentOutcome, setPaymentOutcome] = useState<{
    status: "success" | "failed";
    plan: PlanId;
    message: string;
  } | null>(null);
  const [confirmState, setConfirmState] = useState<{
    kind: "cancel" | "downgrade";
    targetPlan?: PlanId;
    title: string;
    description: string;
    confirmLabel: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    api.billing
      .summary()
      .then((data) => {
        if (!active) return;
        setSummary(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Could not load billing summary."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const proceedPlanChange = async (targetPlan: PlanId) => {
    setBusyPlan(targetPlan);
    try {
      const checkout = await api.billing.createCheckout(targetPlan);

      // Direct switch to Free (no payment needed)
      if (targetPlan === "free") {
        const verified = await api.billing.verifyPayment({
          plan: "free",
          mode: checkout.mode,
          mockPaymentToken: checkout.mockPaymentToken,
        });
        setSummary(verified.subscription);
        await refreshUser();
        toast({
          type: "info",
          title: "Plan changed to Free",
          description: verified.message,
        });
        return;
      }

      if (checkout.mode === "razorpay" && checkout.orderId) {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          throw new Error("Could not load Razorpay Checkout script.");
        }

        const rzp = new window.Razorpay({
          key:
            checkout.razorpayKeyId ||
            process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
            "",
          amount: checkout.amount,
          currency: checkout.currency || "INR",
          name: "FlowPilot SaaS",
          description: `${PLANS[targetPlan].name} Monthly Subscription (Test Mode)`,
          order_id: checkout.orderId,
          prefill: {
            name: user?.name || "",
            email: user?.email || "",
          },
          theme: { color: "#4f46e5" },
          handler: async (response: RazorpayHandlerPayload) => {
            try {
              const verified = await api.billing.verifyPayment({
                plan: targetPlan,
                mode: "razorpay",
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              });
              setSummary(verified.subscription);
              await refreshUser();
              toast({
                type: "success",
                title: `Upgraded to ${PLANS[targetPlan].name}!`,
                description:
                  "Razorpay test payment verified and subscription synced.",
              });
            } catch (err) {
              toast({
                type: "error",
                title: "Payment verification failed",
                description:
                  err instanceof Error ? err.message : "Could not verify.",
              });
            }
          },
        });
        rzp.open();
      } else {
        // Clean Mock Checkout Modal
        setMockCheckout(checkout);
      }
    } catch (err) {
      toast({
        type: "error",
        title: "Checkout failed",
        description:
          err instanceof Error ? err.message : "Unable to start checkout.",
      });
    } finally {
      setBusyPlan(null);
    }
  };

  const handleSelectPlan = async (targetPlan: PlanId) => {
    if (!summary || targetPlan === summary.plan) return;

    const targetDef = PLANS[targetPlan];
    if (
      targetDef.maxWebsites !== null &&
      summary.usage.activeWebsites > targetDef.maxWebsites
    ) {
      const excess = summary.usage.activeWebsites - targetDef.maxWebsites;
      setConfirmState({
        kind: "downgrade",
        targetPlan,
        title: `Downgrade to ${targetDef.name} Plan?`,
        description: `The ${targetDef.name} plan allows ${targetDef.maxWebsites} active website(s). ${excess} excess website(s) will be safely paused without deleting any audit history.`,
        confirmLabel: `Downgrade to ${targetDef.name}`,
      });
      return;
    }

    await proceedPlanChange(targetPlan);
  };

  const handleMockConfirm = async (simulateFailure: boolean) => {
    if (!mockCheckout) return;
    setMockVerifying(true);
    try {
      const res = await api.billing.verifyPayment({
        plan: mockCheckout.plan,
        mode: "mock",
        mockPaymentToken: mockCheckout.mockPaymentToken,
        simulateFailure,
      });
      setSummary(res.subscription);
      await refreshUser();
      setMockCheckout(null);
      setPaymentOutcome({
        status: simulateFailure ? "failed" : "success",
        plan: mockCheckout.plan,
        message: res.message,
      });
      toast({
        type: simulateFailure ? "error" : "success",
        title: simulateFailure
          ? "Payment Declined"
          : `Welcome to ${PLANS[mockCheckout.plan].name}!`,
        description: res.message,
      });
    } catch (err) {
      toast({
        type: "error",
        title: "Mock payment error",
        description: err instanceof Error ? err.message : "Request failed.",
      });
    } finally {
      setMockVerifying(false);
    }
  };

  const executeCancel = async () => {
    setCancelling(true);
    try {
      const res = await api.billing.cancelSubscription();
      setSummary(res.subscription);
      await refreshUser();
      setConfirmState(null);
      toast({
        type: "info",
        title: "Subscription cancelled",
        description: res.message,
      });
    } catch (err) {
      toast({
        type: "error",
        title: "Cancellation failed",
        description: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setCancelling(false);
    }
  };

  const handleCancel = () => {
    setConfirmState({
      kind: "cancel",
      title: "Cancel Paid Subscription?",
      description:
        "Your account will return to the Free plan (1 active website, Daily schedule, no AI suggestions). Any excess active websites will be safely paused, never deleted.",
      confirmLabel: "Yes, Cancel Subscription",
    });
  };

  return (
    <AppShell>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Billing &amp; Subscription Plans
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your FlowPilot plan in test mode with server-side limit
          enforcement and verified webhook sync.
        </p>
      </div>

      {loading ? (
        <div className="mt-6 flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
        </div>
      ) : error || !summary ? (
        <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
          {error || "Unable to load subscription details."}
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-medium text-slate-500">
                  Current Plan
                </span>
                <PlanBadge plan={summary.plan} />
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-700">
                  {summary.status.replace("_", " ")}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-700">
                Active websites:{" "}
                <strong>
                  {summary.usage.activeWebsites} /{" "}
                  {summary.usage.maxWebsites ?? "Unlimited"}
                </strong>{" "}
                ({summary.usage.totalWebsites} total saved)
              </p>
              {summary.currentPeriodEnd ? (
                <p className="mt-0.5 text-xs text-slate-500">
                  Current cycle ends{" "}
                  {new Date(summary.currentPeriodEnd).toLocaleDateString()}
                </p>
              ) : null}
            </div>

            {summary.plan !== "free" ? (
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancel}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                {cancelling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                Cancel Subscription
              </button>
            ) : null}
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            {PLAN_LIST.map((plan) => {
              const isCurrent = summary.plan === plan.id;
              const isLoading = busyPlan === plan.id;
              return (
                <div
                  key={plan.id}
                  className={`flex flex-col justify-between rounded-2xl border bg-white p-6 ${
                    isCurrent
                      ? "border-indigo-600 ring-2 ring-indigo-600/20"
                      : "border-slate-200"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-bold text-slate-900">
                        {plan.name}
                      </h2>
                      {isCurrent ? (
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          Active
                        </span>
                      ) : plan.priorityQueue ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
                          <Sparkles className="h-3 w-3" /> Priority
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{plan.tagline}</p>

                    <div className="mt-4 flex items-baseline gap-1">
                      <span className="text-3xl font-extrabold text-slate-900">
                        {plan.priceLabel}
                      </span>
                      <span className="text-xs text-slate-500">/ month</span>
                    </div>

                    <ul className="mt-5 space-y-2">
                      {plan.features.map((feat) => (
                        <li
                          key={feat}
                          className="flex items-start gap-2 text-xs text-slate-700"
                        >
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={isCurrent || busyPlan !== null}
                    onClick={() => void handleSelectPlan(plan.id)}
                    className={`mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                      isCurrent
                        ? "cursor-default bg-slate-100 text-slate-500"
                        : plan.highlighted
                          ? "bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
                          : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Preparing checkout…
                      </>
                    ) : isCurrent ? (
                      "Current Plan"
                    ) : plan.priceInr === 0 ? (
                      "Downgrade to Free"
                    ) : (
                      `Switch to ${plan.name}`
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Downgrade policy notice */}
          <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-600">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
            <div>
              <p className="font-semibold text-slate-900">
                Safe Downgrade &amp; Server-Side Limit Policy
              </p>
              <p className="mt-1 leading-relaxed">
                All plan limits (maximum websites, shortest audit interval, and AI
                suggestion eligibility) are enforced on the Express backend. If you
                downgrade with more active sites than your new plan allows, FlowPilot
                keeps the most recently created site(s) active up to the quota and
                automatically pauses the rest without deleting historical reports.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-900">
              Billing &amp; Webhook Sync History
            </h2>
            {summary.history.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                No payment or subscription events recorded yet.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-4 py-3 font-semibold">Event</th>
                      <th className="px-4 py-3 font-semibold">Plan</th>
                      <th className="px-4 py-3 font-semibold">Amount</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {summary.history.map((h) => (
                      <tr key={h.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3.5 font-medium text-slate-800">
                          {h.event}
                        </td>
                        <td className="px-4 py-3.5">
                          <PlanBadge plan={h.plan} />
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">
                          {h.amount != null
                            ? `₹${(h.amount / 100).toFixed(0)}`
                            : "—"}
                        </td>
                        <td className="px-4 py-3.5 capitalize text-slate-600">
                          {h.status}
                        </td>
                        <td className="px-4 py-3.5 text-slate-500">
                          {formatRelativeDate(h.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {mockCheckout ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <CreditCard className="h-5 w-5" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      FlowPilot Checkout
                    </h3>
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700 ring-1 ring-indigo-200">
                      Test Mode
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {PLANS[mockCheckout.plan].name} Monthly Subscription
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMockCheckout(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close checkout"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>{PLANS[mockCheckout.plan].name} Plan</span>
                <span>{PLANS[mockCheckout.plan].maxWebsitesLabel}</span>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                <span>Audit Schedule</span>
                <span>{PLANS[mockCheckout.plan].shortestScheduleLabel}</span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 text-sm">
                <span className="font-semibold text-slate-700">
                  Total due today
                </span>
                <span className="text-lg font-extrabold text-slate-900">
                  {PLANS[mockCheckout.plan].priceLabel}
                </span>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Test Payment Method
              </p>
              <div className="mt-2 flex items-center justify-between text-xs text-slate-700">
                <span className="font-mono font-semibold">
                  4242 •••• •••• 4242
                </span>
                <span className="font-mono text-slate-500">12/28 · CVC 123</span>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                Test mode payment — no real card will be charged.
              </p>
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                disabled={mockVerifying}
                onClick={() => void handleMockConfirm(false)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {mockVerifying ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                Pay {PLANS[mockCheckout.plan].priceLabel} (Test Mode)
              </button>
              <button
                type="button"
                disabled={mockVerifying}
                onClick={() => void handleMockConfirm(true)}
                className="inline-flex w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
              >
                Simulate Declined Payment
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Payment Confirmation / Receipt Modal */}
      {paymentOutcome ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-2xl">
            {paymentOutcome.status === "success" ? (
              <>
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 ring-8 ring-emerald-50">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <h3 className="mt-5 text-xl font-extrabold text-slate-900">
                  Payment Successful!
                </h3>
                <p className="mt-1.5 text-sm text-slate-600">
                  Your account has been upgraded to the{" "}
                  <strong className="text-indigo-600">
                    {PLANS[paymentOutcome.plan].name} Plan
                  </strong>
                  .
                </p>

                <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left text-xs">
                  <div className="flex items-center justify-between py-1">
                    <span className="text-slate-500">Plan Activated</span>
                    <span className="font-bold text-slate-900">
                      {PLANS[paymentOutcome.plan].name}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-slate-500">Amount Paid (Test)</span>
                    <span className="font-bold text-slate-900">
                      {PLANS[paymentOutcome.plan].priceLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-slate-500">Website Quota</span>
                    <span className="font-semibold text-slate-800">
                      {PLANS[paymentOutcome.plan].maxWebsitesLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-slate-500">AI Suggestions</span>
                    <span className="font-semibold text-emerald-700">
                      Unlocked (Gemini AI)
                    </span>
                  </div>
                </div>

                <div className="mt-6 flex flex-col gap-2.5">
                  <Link
                    href="/dashboard"
                    onClick={() => setPaymentOutcome(null)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700"
                  >
                    Go to Websites &amp; Run AI Audit
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setPaymentOutcome(null)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Stay on Billing
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-600 ring-8 ring-rose-50">
                  <XCircle className="h-8 w-8" />
                </div>
                <h3 className="mt-5 text-xl font-extrabold text-slate-900">
                  Payment Declined
                </h3>
                <p className="mt-1.5 text-sm text-slate-600">
                  Your test payment was declined. Your existing subscription plan
                  remains unchanged.
                </p>
                <div className="mt-6 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const retryPlan = paymentOutcome.plan;
                      setPaymentOutcome(null);
                      void handleSelectPlan(retryPlan);
                    }}
                    className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                  >
                    Try Again
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentOutcome(null)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ""}
        description={confirmState?.description ?? ""}
        confirmLabel={confirmState?.confirmLabel}
        tone={confirmState?.kind === "downgrade" ? "warning" : "danger"}
        loading={cancelling || busyPlan !== null}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          if (!confirmState) return;
          if (confirmState.kind === "cancel") {
            void executeCancel();
          } else if (confirmState.targetPlan) {
            const target = confirmState.targetPlan;
            setConfirmState(null);
            void proceedPlanChange(target);
          }
        }}
      />
    </AppShell>
  );
}
