"use client";

/** Calculators. Every result comes from the figures typed in above it. */
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  CARD,
  Figures,
  HEADING,
  MUTED,
  NumberField,
  PageHeading,
} from "@/components/marketplace/ui";
import {
  formatMoney,
  formatMonths,
  monthlyPayment,
  monthsToSave,
  payOff,
} from "@/components/marketplace/loan-math";

const FIELD_GRID = "grid grid-cols-1 gap-4 md:grid-cols-3";

interface LoanDefaults {
  amount: number;
  rate: number;
  months: number;
}

function LoanCalculator({ start }: { start: LoanDefaults }) {
  const [amount, setAmount] = useState(start.amount);
  const [rate, setRate] = useState(start.rate);
  const [months, setMonths] = useState(start.months);
  const payment = monthlyPayment(amount, rate, months);
  const total = payment * months;
  return (
    <div className="space-y-6">
      <div className={FIELD_GRID}>
        <NumberField label="Loan amount ($)" value={amount} onChange={setAmount} />
        <NumberField label="Interest rate (%)" value={rate} onChange={setRate} step={0.1} />
        <NumberField label="Term (months)" value={months} onChange={setMonths} />
      </div>
      <Figures
        items={[
          ["Monthly payment", formatMoney(payment)],
          ["Total interest", formatMoney(Math.max(0, total - amount))],
          ["Total paid", formatMoney(total)],
        ]}
      />
    </div>
  );
}

function PayoffCalculator() {
  const [balance, setBalance] = useState(5000);
  const [rate, setRate] = useState(18);
  const [payment, setPayment] = useState(200);
  const result = payOff(balance, rate, payment);
  return (
    <div className="space-y-6">
      <div className={FIELD_GRID}>
        <NumberField label="Current balance ($)" value={balance} onChange={setBalance} />
        <NumberField label="APR (%)" value={rate} onChange={setRate} step={0.1} />
        <NumberField label="Monthly payment ($)" value={payment} onChange={setPayment} />
      </div>
      {result ? (
        <Figures
          items={[
            ["Time to pay off", formatMonths(result.months)],
            ["Total interest", formatMoney(result.interest)],
          ]}
        />
      ) : (
        <p role="status" className={MUTED}>
          That payment does not cover the monthly interest, so the balance
          would never be paid off. Try a higher payment.
        </p>
      )}
    </div>
  );
}

function UtilizationCalculator() {
  const [limit, setLimit] = useState(10000);
  const [balance, setBalance] = useState(3000);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <NumberField label="Credit limit ($)" value={limit} onChange={setLimit} />
        <NumberField label="Current balance ($)" value={balance} onChange={setBalance} />
      </div>
      {limit > 0 ? (
        <Figures
          items={[
            ["Utilization", `${((balance / limit) * 100).toFixed(1)}%`],
            ["Balance at 30%", formatMoney(limit * 0.3)],
            ["Balance at 10%", formatMoney(limit * 0.1)],
          ]}
        />
      ) : (
        <p role="status" className={MUTED}>
          Enter a credit limit to see your utilization.
        </p>
      )}
    </div>
  );
}

function SavingsCalculator() {
  const [goal, setGoal] = useState(5000);
  const [saved, setSaved] = useState(500);
  const [perMonth, setPerMonth] = useState(250);
  const months = monthsToSave(goal, saved, perMonth);
  return (
    <div className="space-y-6">
      <div className={FIELD_GRID}>
        <NumberField label="Goal ($)" value={goal} onChange={setGoal} />
        <NumberField label="Saved so far ($)" value={saved} onChange={setSaved} />
        <NumberField label="Added each month ($)" value={perMonth} onChange={setPerMonth} />
      </div>
      {months === null ? (
        <p role="status" className={MUTED}>
          Enter a monthly amount to see how long the goal would take.
        </p>
      ) : (
        <Figures
          items={[
            ["Time to reach it", months === 0 ? "Already there" : formatMonths(months)],
            ["Still to save", formatMoney(Math.max(0, goal - saved))],
          ]}
        />
      )}
      <p className={MUTED}>Interest on your savings is not included.</p>
    </div>
  );
}

const CALCULATORS = [
  { id: "loan", name: "Loan payment", icon: "banknotes" },
  { id: "debt", name: "Debt payoff", icon: "trending-down" },
  { id: "utilization", name: "Utilization", icon: "credit-card" },
  { id: "mortgage", name: "Mortgage", icon: "home" },
  { id: "savings", name: "Savings goal", icon: "target" },
] as const;

type CalculatorId = (typeof CALCULATORS)[number]["id"];

const BODIES: Record<CalculatorId, React.ReactNode> = {
  loan: (
    <LoanCalculator key="loan" start={{ amount: 10000, rate: 7.5, months: 36 }} />
  ),
  debt: <PayoffCalculator />,
  utilization: <UtilizationCalculator />,
  mortgage: (
    <LoanCalculator key="mortgage" start={{ amount: 300000, rate: 6.5, months: 360 }} />
  ),
  savings: <SavingsCalculator />,
};

export default function CalculatorsPage() {
  const [active, setActive] = useState<CalculatorId>("loan");
  const current = CALCULATORS.find((c) => c.id === active) ?? CALCULATORS[0];
  return (
    <div className="space-y-6">
      <PageHeading title="Calculators">
        The starting figures are examples, not offers. Replace them with your
        own.
      </PageHeading>
      <div className="flex flex-wrap gap-2">
        {CALCULATORS.map((calc) => (
          <button
            key={calc.id}
            type="button"
            aria-pressed={active === calc.id}
            onClick={() => setActive(calc.id)}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 text-sm font-medium ${
              active === calc.id
                ? "border-emerald-600 bg-emerald-600 text-white"
                : "border-gray-300 text-gray-700 hover:bg-gray-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <Icon name={calc.icon} className="h-5 w-5" />
            {calc.name}
          </button>
        ))}
      </div>
      <section aria-labelledby="calculator-heading" className={CARD}>
        <h2 id="calculator-heading" className={`mb-6 ${HEADING}`}>
          {current.name}
        </h2>
        {BODIES[active]}
        {active === "mortgage" && (
          <p className={`mt-4 ${MUTED}`}>
            Principal and interest only. Property tax, insurance and fees are
            not included.
          </p>
        )}
      </section>
    </div>
  );
}
