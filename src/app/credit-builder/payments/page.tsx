"use client";

/**
 * Payment planner for the reader's recorded debts. It shows no score effect,
 * and starts with no budget: a default would be a figure nobody entered.
 */

import { useState } from "react";
import {
  PAYOFF_ORDERS,
  PayoffResults,
} from "@/components/credit-builder/PayoffResults";
import { useRecordedDebts } from "@/components/credit-builder/useRecordedDebts";
import {
  BODY_CLASS,
  EmptyPanel,
  Field,
  formatDollars,
  HEADING_CLASS,
  LoadingPanel,
  PageHeader,
  PANEL_CLASS,
  parseAmount,
  SECONDARY_BUTTON_CLASS,
} from "@/components/credit/ScreenParts";
import { useAuth } from "@/hooks/useAuth";
import type {
  PayoffDebt,
  PayoffOrder,
} from "@/lib/credit-builder/payoff-planner";

function DebtList({ debts }: { debts: readonly PayoffDebt[] }) {
  const total = debts.reduce((sum, debt) => sum + debt.balance, 0);
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Your debts</h2>
      <p className={`mt-1 ${BODY_CLASS}`}>
        Total owed: <strong>{formatDollars(total)}</strong>
      </p>
      <ul className="mt-4 divide-y divide-gray-200 dark:divide-slate-700">
        {debts.map((debt) => (
          <li key={debt.id} className="flex flex-wrap justify-between gap-2 py-3">
            <span className="font-medium text-gray-900 dark:text-white">
              {debt.name}
            </span>
            <span className={BODY_CLASS}>
              {formatDollars(debt.balance)} at {debt.apr}%, minimum{" "}
              {formatDollars(debt.minimumPayment)} a month
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Planner({ debts }: { debts: readonly PayoffDebt[] }) {
  const [budget, setBudget] = useState("");
  const [order, setOrder] = useState<PayoffOrder>("avalanche");
  return (
    <>
      <DebtList debts={debts} />
      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Your plan</h2>
        <div className="mt-4 max-w-sm">
          <Field
            label="Monthly budget for debt ($)"
            type="number"
            min={0}
            value={budget}
            onChange={setBudget}
          />
        </div>
        <div
          role="group"
          aria-label="Payoff order"
          className="mt-4 flex flex-wrap gap-3"
        >
          {PAYOFF_ORDERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={order === id}
              onClick={() => setOrder(id)}
              className={`${SECONDARY_BUTTON_CLASS} aria-pressed:border-emerald-600 aria-pressed:text-emerald-800`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
      <PayoffResults debts={debts} budget={parseAmount(budget)} detail={order} />
    </>
  );
}

export default function PaymentPlannerPage() {
  const { loading: isAuthLoading } = useAuth();
  const { state, reload } = useRecordedDebts();

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader
        title="Payment planner"
        back={{ href: "/credit-builder", label: "credit builder" }}
      >
        See how long your recorded debts would take to clear on your budget.
      </PageHeader>
      {(isAuthLoading || state.status === "loading") && (
        <LoadingPanel label="Loading your debts..." />
      )}
      {!isAuthLoading && state.status === "error" && (
        <DebtsError message={state.message} onRetry={() => void reload()} />
      )}
      {!isAuthLoading && state.status === "ready" && state.debts.length === 0 && (
        <EmptyPanel
          title="No debts on your account yet"
          actions={[
            {
              href: "/credit-builder/debt-strategy",
              label: "Try it with your own figures",
            },
          ]}
        >
          This planner uses the debts recorded in your account, and there are
          none.
        </EmptyPanel>
      )}
      {!isAuthLoading && state.status === "ready" && state.debts.length > 0 && (
        <Planner debts={state.debts} />
      )}
    </div>
  );
}

function DebtsError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className={PANEL_CLASS}>
      <p className="font-medium text-gray-900 dark:text-white">
        Your debts could not be loaded
      </p>
      <p className={`mt-1 ${BODY_CLASS}`}>{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className={`mt-4 ${SECONDARY_BUTTON_CLASS}`}
      >
        Try again
      </button>
    </div>
  );
}
