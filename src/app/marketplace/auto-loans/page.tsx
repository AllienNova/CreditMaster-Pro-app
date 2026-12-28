"use client";

/**
 * Auto loan costs worked out from the reader's own figures.
 *
 * Fynvita has no auto lender connected, so no lender, rate or approval odds
 * are shown. The rate is whatever the reader was quoted.
 */
import { useState } from "react";
import Link from "next/link";
import {
  CARD,
  EmptyCard,
  Figures,
  HEADING,
  MUTED,
  NumberField,
  PageHeading,
  SECONDARY,
} from "@/components/marketplace/ui";
import { formatMoney } from "@/components/marketplace/loan-math";
import {
  calculateAffordability,
  compareTerms,
} from "@/lib/commerce/calculators/auto-loan-calculator";

const TERMS = [36, 48, 60, 72, 84];
const MAX_DEBT_SHARE = 0.36;
const AFFORD_TERM = 60;
const CELL = "py-2.5 pr-4 text-right tabular-nums text-gray-900 dark:text-white";
const HEAD = "pb-2 pr-4 text-right font-medium text-gray-600 dark:text-slate-300";

export default function AutoLoansPage() {
  const [price, setPrice] = useState(30000);
  const [down, setDown] = useState(5000);
  const [rate, setRate] = useState(7);
  const [income, setIncome] = useState(6000);
  const [debt, setDebt] = useState(400);

  const terms = compareTerms(price, down, rate / 100, TERMS);
  const afford = calculateAffordability(
    income,
    debt,
    MAX_DEBT_SHARE,
    rate / 100,
    AFFORD_TERM,
  );

  return (
    <div className="space-y-8">
      <PageHeading title="Auto loan costs">
        Enter the car, your down payment and the rate you were quoted. The
        starting figures are examples, not offers.
      </PageHeading>

      <section aria-labelledby="auto-compare" className={CARD}>
        <h2 id="auto-compare" className={`mb-4 ${HEADING}`}>
          Cost by loan length
        </h2>
        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <NumberField label="Vehicle price ($)" value={price} onChange={setPrice} />
          <NumberField label="Down payment ($)" value={down} onChange={setDown} />
          <NumberField label="APR you were quoted (%)" value={rate} onChange={setRate} step={0.1} />
        </div>
        <div
          role="region"
          aria-label="Loan length table"
          tabIndex={0}
          className="overflow-x-auto"
        >
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 dark:border-slate-700">
                <th scope="col" className="pb-2 pr-4 text-left font-medium text-gray-600 dark:text-slate-300">
                  Term
                </th>
                <th scope="col" className={HEAD}>Monthly</th>
                <th scope="col" className={HEAD}>Interest</th>
                <th scope="col" className={HEAD}>Loan total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {terms.map((t) => (
                <tr key={t.termMonths}>
                  <th scope="row" className="py-2.5 pr-4 text-left font-medium text-gray-900 dark:text-white">
                    {t.termMonths} months
                  </th>
                  <td className={CELL}>{formatMoney(t.monthlyPayment)}</td>
                  <td className={CELL}>{formatMoney(t.totalInterest)}</td>
                  <td className={CELL}>{formatMoney(t.totalCost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={`mt-4 ${MUTED}`}>
          Estimates from the figures above. Tax, registration and dealer fees
          are not included, and lenders often charge more for longer terms.
        </p>
      </section>

      <section aria-labelledby="auto-afford" className={CARD}>
        <h2 id="auto-afford" className={`mb-4 ${HEADING}`}>
          What fits your budget
        </h2>
        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          <NumberField label="Monthly income before tax ($)" value={income} onChange={setIncome} />
          <NumberField label="Monthly debt payments ($)" value={debt} onChange={setDebt} />
        </div>
        <Figures
          items={[
            ["Room for a car payment", formatMoney(afford.maxMonthlyPayment)],
            ["Loan that payment covers", formatMoney(afford.maxLoanAmount)],
          ]}
        />
        <p className={`mt-4 ${MUTED}`}>
          Assumes a {AFFORD_TERM}-month loan at the rate above and keeps all
          debt payments within {MAX_DEBT_SHARE * 100}% of your income. That
          share is a rule of thumb. A lender may use a different one.
        </p>
      </section>

      <EmptyCard title="No auto lenders are listed yet">
        <p className="mb-3">
          Fynvita is not connected to an auto lender, so it cannot show rates
          or tell you whether you would be approved.
        </p>
        <Link href="/marketplace/auto-insurance" className={SECONDARY}>
          Read about auto insurance
        </Link>
      </EmptyCard>
    </div>
  );
}
