"use client";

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
import {
  formatMoney,
  monthlyPayment,
} from "@/components/marketplace/loan-math";

export default function BuilderLoansPage() {
  const [amount, setAmount] = useState(1000);
  const [rate, setRate] = useState(12);
  const [months, setMonths] = useState(12);
  const payment = monthlyPayment(amount, rate, months);
  const total = payment * months;

  return (
    <div className="space-y-8">
      <PageHeading title="Credit-builder loans">
        Check what a loan would cost before you apply for one.
      </PageHeading>

      <section aria-labelledby="builder-cost" className={CARD}>
        <h2 id="builder-cost" className={HEADING}>
          Cost calculator
        </h2>
        <p className={`mb-4 mt-1 ${MUTED}`}>
          The starting figures are examples. Enter the terms a lender gave you.
        </p>
        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <NumberField label="Loan amount ($)" value={amount} onChange={setAmount} />
          <NumberField label="APR (%)" value={rate} onChange={setRate} step={0.1} />
          <NumberField label="Term (months)" value={months} onChange={setMonths} />
        </div>
        <Figures
          items={[
            ["Monthly payment", formatMoney(payment)],
            ["Total interest", formatMoney(Math.max(0, total - amount))],
            ["Total paid", formatMoney(total)],
          ]}
        />
        <p className={`mt-4 ${MUTED}`}>
          Based on what you entered. Monthly or sign-up fees are not included.
        </p>
      </section>

      <section aria-labelledby="builder-ask">
        <h2 id="builder-ask" className={HEADING}>
          Questions to ask a lender
        </h2>
        <ul className={`mt-3 list-disc space-y-2 pl-5 ${MUTED}`}>
          <li>When do I receive the money: at the start, or after I repay?</li>
          <li>Which credit bureaus do you report to, and how often?</li>
          <li>What fees apply on top of the interest?</li>
          <li>What happens, and what is reported, if I pay late or stop early?</li>
        </ul>
      </section>

      <EmptyCard title="No lenders are listed yet">
        <p className="mb-3">
          Fynvita has no lending partner for builder loans, so there are no
          offers to compare here.
        </p>
        <Link href="/credit-builder/secured-card" className={SECONDARY}>
          Compare secured cards
        </Link>
      </EmptyCard>
    </div>
  );
}
