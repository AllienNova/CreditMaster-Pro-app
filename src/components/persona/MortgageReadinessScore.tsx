/**
 * Works out two figures a mortgage lender looks at, from the reader's own
 * numbers. It gives no readiness score: lenders set their own limits.
 */

"use client";

import { useState } from "react";
import {
  BODY_CLASS,
  Field,
  formatDollars,
  HEADING_CLASS,
  PANEL_CLASS,
  parseAmount,
} from "@/components/credit/ScreenParts";

const EMPTY_PLAN = {
  price: "",
  downPayment: "",
  income: "",
  debts: "",
  housing: "",
};

const percent = (part: number, whole: number): string =>
  `${Math.round((part / whole) * 1000) / 10}%`;

function Figure({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <dt className={BODY_CLASS}>{label}</dt>
      <dd className="text-2xl font-bold text-gray-900 dark:text-white">
        {value}
      </dd>
      <dd className={`mt-1 ${BODY_CLASS}`}>{note}</dd>
    </div>
  );
}

export default function MortgageReadinessScore() {
  const [plan, setPlan] = useState(EMPTY_PLAN);
  const set = (field: keyof typeof EMPTY_PLAN) => (value: string) =>
    setPlan({ ...plan, [field]: value });

  const price = parseAmount(plan.price);
  const downPayment = parseAmount(plan.downPayment);
  const income = parseAmount(plan.income);
  const debts = parseAmount(plan.debts);
  const housing = parseAmount(plan.housing);
  const isTooLarge =
    price !== null && downPayment !== null && downPayment > price;
  const hasDownPayment = Boolean(price) && downPayment !== null && !isTooLarge;
  const hasDebtRatio = Boolean(income) && debts !== null && housing !== null;

  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Plan a home purchase</h2>
      <p className={`mt-2 ${BODY_CLASS}`}>
        Enter your figures to see your down payment and debt-to-income ratio.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Home price ($)" type="number" min={0} value={plan.price} onChange={set("price")} />
        <Field label="Down payment ($)" type="number" min={0} value={plan.downPayment} onChange={set("downPayment")} />
        <Field label="Monthly income before tax ($)" type="number" min={0} value={plan.income} onChange={set("income")} />
        <Field label="Monthly debt payments ($)" type="number" min={0} value={plan.debts} onChange={set("debts")} hint="Cards, car, student and other loans. Leave out rent." />
        <Field label="Expected monthly mortgage payment ($)" type="number" min={0} value={plan.housing} onChange={set("housing")} hint="Include taxes and insurance." />
      </div>
      {isTooLarge && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          The down payment is more than the home price.
        </p>
      )}
      {(hasDownPayment || hasDebtRatio) && (
        <div role="status" className="mt-6">
          <dl className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            {hasDownPayment && (
              <Figure
                label="Down payment"
                value={percent(downPayment ?? 0, price ?? 1)}
                note={`You would borrow ${formatDollars((price ?? 0) - (downPayment ?? 0))}.`}
              />
            )}
            {hasDebtRatio && (
              <Figure
                label="Debt-to-income ratio"
                value={percent((debts ?? 0) + (housing ?? 0), income ?? 1)}
                note="Monthly debts plus the mortgage, divided by income before tax."
              />
            )}
          </dl>
          <p className={`mt-4 ${BODY_CLASS}`}>
            Based on what you entered. Lenders set their own limits and also look
            at your credit, savings and work history. This is not a loan
            decision.
          </p>
        </div>
      )}
    </section>
  );
}
