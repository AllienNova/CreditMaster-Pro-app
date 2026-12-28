"use client";

/**
 * Compares payoff orders over the reader's recorded debts plus any they type
 * in. The old consolidation cards quoted rates, fees and "impact" that came
 * from no lender, so they are gone.
 */

import { useState } from "react";
import { PayoffResults } from "@/components/credit-builder/PayoffResults";
import { useRecordedDebts } from "@/components/credit-builder/useRecordedDebts";
import {
  BODY_CLASS,
  ErrorPanel,
  Field,
  formatDollars,
  HEADING_CLASS,
  LoadingPanel,
  PageHeader,
  PANEL_CLASS,
  parseAmount,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/components/credit/ScreenParts";
import { CheckList } from "@/components/credit/CheckList";
import type { PayoffDebt } from "@/lib/credit-builder/payoff-planner";

const EMPTY_FORM = {
  name: "",
  balance: "",
  apr: "",
  minimum: "",
  isCard: true,
};

const CONSOLIDATION_CHECKS = [
  "Compare the total cost, not only the monthly payment. A longer term can cost more.",
  "Count every fee, such as an origination or balance transfer fee.",
  "On a promotional rate, check what the rate becomes when it ends.",
  "A loan secured on your home puts the home at risk if you fall behind.",
  "A nonprofit credit counselor can go through your options with you.",
];

function toDebt(form: typeof EMPTY_FORM, id: string): PayoffDebt | null {
  const balance = parseAmount(form.balance);
  const apr = parseAmount(form.apr);
  const minimumPayment = parseAmount(form.minimum);
  if (!form.name.trim() || !balance || apr === null || minimumPayment === null) {
    return null;
  }
  return {
    id,
    name: form.name.trim(),
    type: form.isCard ? "credit_card" : "other",
    balance,
    apr,
    minimumPayment,
  };
}

function AddDebtForm({ onAdd }: { onAdd: (debt: PayoffDebt) => void }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [nextId, setNextId] = useState(1);
  const debt = toDebt(form, `entered-${nextId}`);
  const set = (field: "name" | "balance" | "apr" | "minimum") => (value: string) =>
    setForm({ ...form, [field]: value });

  return (
    <form
      className={PANEL_CLASS}
      onSubmit={(event) => {
        event.preventDefault();
        if (!debt) return;
        onAdd(debt);
        setNextId(nextId + 1);
        setForm(EMPTY_FORM);
      }}
    >
      <h2 className={HEADING_CLASS}>Add a debt</h2>
      <p className={`mt-1 ${BODY_CLASS}`}>
        Used on this page only. It is not saved to your account.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Name" value={form.name} onChange={set("name")} />
        <Field label="Balance ($)" type="number" min={0} value={form.balance} onChange={set("balance")} />
        <Field label="Interest rate (APR %)" type="number" min={0} value={form.apr} onChange={set("apr")} />
        <Field label="Minimum payment ($ a month)" type="number" min={0} value={form.minimum} onChange={set("minimum")} />
      </div>
      <label className={`mt-4 flex min-h-11 items-center gap-3 ${BODY_CLASS}`}>
        <input
          type="checkbox"
          checked={form.isCard}
          onChange={(event) => setForm({ ...form, isCard: event.target.checked })}
          className="h-5 w-5"
        />
        This is a credit card
      </label>
      <button type="submit" disabled={!debt} className={`mt-4 ${PRIMARY_BUTTON_CLASS}`}>
        Add debt
      </button>
    </form>
  );
}

function DebtTable({ debts, onRemove }: { debts: readonly PayoffDebt[]; onRemove: (id: string) => void }) {
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Debts in this comparison</h2>
      {debts.length === 0 ? (
        <p className={`mt-2 ${BODY_CLASS}`}>
          None yet. Add a debt to compare payoff orders.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-gray-200 dark:divide-slate-700">
          {debts.map((debt) => (
            <li key={debt.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span>
                <span className="block font-medium text-gray-900 dark:text-white">{debt.name}</span>
                <span className={BODY_CLASS}>
                  {formatDollars(debt.balance)} at {debt.apr}%, minimum{" "}
                  {formatDollars(debt.minimumPayment)} a month
                </span>
              </span>
              <button
                type="button"
                aria-label={`Leave out ${debt.name}`}
                onClick={() => onRemove(debt.id)}
                className={SECONDARY_BUTTON_CLASS}
              >
                Leave out
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function DebtStrategyPage() {
  const { state, reload } = useRecordedDebts();
  const [entered, setEntered] = useState<PayoffDebt[]>([]);
  const [leftOut, setLeftOut] = useState<readonly string[]>([]);
  const [budget, setBudget] = useState("");

  const recorded = state.status === "ready" ? state.debts : [];
  const debts = [...recorded, ...entered].filter(
    (debt) => !leftOut.includes(debt.id),
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader
        title="Debt payoff comparison"
        back={{ href: "/credit-builder", label: "credit builder" }}
      >
        Compare the order you pay debts in, and what each would cost in interest.
      </PageHeader>
      {state.status === "loading" && <LoadingPanel label="Loading your debts..." />}
      {state.status === "error" && (
        <ErrorPanel
          message="We could not load your recorded debts. You can still add debts below."
          onRetry={() => void reload()}
        />
      )}
      {state.status !== "loading" && (
        <>
          <DebtTable debts={debts} onRemove={(id) => setLeftOut([...leftOut, id])} />
          <AddDebtForm onAdd={(debt) => setEntered([...entered, debt])} />
          {debts.length > 0 && (
            <>
              <section className={PANEL_CLASS}>
                <h2 className={HEADING_CLASS}>Your budget</h2>
                <div className="mt-4 max-w-sm">
                  <Field
                    label="How much can you pay toward debt each month? ($)"
                    type="number"
                    min={0}
                    value={budget}
                    onChange={setBudget}
                  />
                </div>
              </section>
              <PayoffResults debts={debts} budget={parseAmount(budget)} />
            </>
          )}
        </>
      )}
      <CheckList title="Before you combine debts into one loan" items={CONSOLIDATION_CHECKS} />
    </div>
  );
}
