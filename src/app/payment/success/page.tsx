/**
 * Where Stripe Checkout returns. Arriving here proves nothing: anyone can open
 * the URL, and Stripe's webhook, which sets the plan, can land a little later.
 * So the page reads the plan on the account and reports that.
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  PageHeader,
  SECONDARY_BUTTON_CLASS,
} from "@/components/credit/ScreenParts";

type State =
  | { status: "checking" }
  | { status: "waiting" }
  | { status: "error" }
  | { status: "active"; planName: string };

const CHECKS = 5;
const CHECK_INTERVAL_MS = 2000;

interface BillingBody {
  plans?: Array<{ id: string; name: string }>;
  subscription?: { planId?: string };
}

/** The paid plan on the account, or null while it is still the Free plan. */
async function fetchPaidPlan(): Promise<string | null> {
  const response = await fetch("/api/payment/billing");
  if (!response.ok) throw new Error(`Status ${response.status}`);
  const { plans = [], subscription } = (await response.json()) as BillingBody;
  if (!subscription?.planId) throw new Error("No subscription in the response");
  if (subscription.planId === "free") return null;
  return plans.find((plan) => plan.id === subscription.planId)?.name ?? "paid";
}

const pause = () => new Promise((resolve) => setTimeout(resolve, CHECK_INTERVAL_MS));

function usePlanConfirmation() {
  const [state, setState] = useState<State>({ status: "checking" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    const check = async () => {
      setState({ status: "checking" });
      try {
        for (let n = 0; n < CHECKS && active; n += 1) {
          if (n > 0) await pause();
          if (!active) return;
          const planName = await fetchPaidPlan();
          if (planName && active) return setState({ status: "active", planName });
        }
        if (active) setState({ status: "waiting" });
      } catch {
        if (active) setState({ status: "error" });
      }
    };
    void check();
    return () => {
      active = false;
    };
  }, [attempt]);

  return { state, retry };
}

export default function PaymentSuccessPage() {
  const { state, retry } = usePlanConfirmation();

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <PageHeader title="Your plan" />
      {state.status === "checking" && <LoadingPanel label="Checking your plan..." />}
      {state.status === "error" && (
        <ErrorPanel
          message="We could not check your plan. This does not affect your payment."
          onRetry={retry}
        />
      )}
      {state.status === "waiting" && (
        <div role="status">
          <EmptyPanel
            title="Your new plan is not showing yet"
            actions={[
              { href: "/billing", label: "Go to billing" },
              { href: "/help/contact", label: "Contact support" },
            ]}
          >
            If you just paid, the update from our payment provider can take a few minutes. You do
            not need to pay again.
          </EmptyPanel>
          <button type="button" onClick={retry} className={`mt-4 ${SECONDARY_BUTTON_CLASS}`}>
            Check again
          </button>
        </div>
      )}
      {state.status === "active" && (
        <div role="status">
          <EmptyPanel
            title={`You are on the ${state.planName} plan`}
            actions={[
              { href: "/dashboard", label: "Go to dashboard" },
              { href: "/billing", label: "See plan and invoices" },
            ]}
          >
            Your plan is active. You can change or cancel it from billing.
          </EmptyPanel>
        </div>
      )}
      <p className="mt-6 text-sm text-gray-600 dark:text-slate-300">
        Something wrong?{" "}
        <Link href="/help/contact" className="font-medium text-emerald-700 underline">
          Contact support
        </Link>
      </p>
    </div>
  );
}
