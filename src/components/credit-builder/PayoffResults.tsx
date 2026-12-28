/** Shows what each payoff order would take, for the debts and budget given. */

import {
  BODY_CLASS,
  EmptyPanel,
  formatDollars,
  HEADING_CLASS,
  PANEL_CLASS,
} from "@/components/credit/ScreenParts";
import {
  formatMonths,
  planPayoff,
  type PayoffDebt,
  type PayoffMonth,
  type PayoffOrder,
} from "@/lib/credit-builder/payoff-planner";

export const PAYOFF_ORDERS: ReadonlyArray<{
  id: PayoffOrder;
  label: string;
  description: string;
}> = [
  {
    id: "avalanche",
    label: "Avalanche",
    description: "Highest interest rate first. Usually costs the least.",
  },
  {
    id: "snowball",
    label: "Snowball",
    description: "Smallest balance first. Clears single debts soonest.",
  },
  {
    id: "cards-first",
    label: "Cards first",
    description: "Card balances first, which can lower your card use.",
  },
];

const HEAD_CELL = "px-4 py-3 font-semibold text-gray-900 dark:text-white";
const CELL = "px-4 py-3 text-gray-700 dark:text-slate-200";
const ROW = "border-b border-gray-200 dark:border-slate-700";
const PREVIEW_MONTHS = 12;

function ScrollTable({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="mt-4 overflow-x-auto">
      <table className="w-full text-left text-sm">{children}</table>
    </div>
  );
}

function OrderRow({ order, debts, budget }: { order: (typeof PAYOFF_ORDERS)[number]; debts: readonly PayoffDebt[]; budget: number }) {
  const plan = planPayoff(debts, budget, order.id);
  const isCleared = plan.status === "cleared";
  return (
    <tr className={ROW}>
      <th scope="row" className={HEAD_CELL}>{order.label}</th>
      <td className={CELL}>
        {isCleared ? formatMonths(plan.months.length) : "Does not clear"}
      </td>
      <td className={CELL}>
        {isCleared ? formatDollars(plan.totalInterest) : "Not available"}
      </td>
      <td className={CELL}>{order.description}</td>
    </tr>
  );
}

function MonthTable({ months }: { months: readonly PayoffMonth[] }) {
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Month by month</h2>
      <ScrollTable label="Monthly payments">
        <thead>
          <tr className={ROW}>
            <th scope="col" className={HEAD_CELL}>Month</th>
            <th scope="col" className={HEAD_CELL}>Payments</th>
            <th scope="col" className={HEAD_CELL}>Left to pay</th>
          </tr>
        </thead>
        <tbody>
          {months.slice(0, PREVIEW_MONTHS).map((month) => (
            <tr key={month.month} className={ROW}>
              <th scope="row" className={HEAD_CELL}>{month.month}</th>
              <td className={CELL}>
                {month.payments
                  .map((payment) => `${payment.name}: ${formatDollars(payment.amount)}`)
                  .join(", ")}
              </td>
              <td className={CELL}>{formatDollars(month.remaining)}</td>
            </tr>
          ))}
        </tbody>
      </ScrollTable>
      {months.length > PREVIEW_MONTHS && (
        <p className={`mt-3 ${BODY_CLASS}`}>
          Showing the first {PREVIEW_MONTHS} of {months.length} months.
        </p>
      )}
    </section>
  );
}

interface PayoffResultsProps {
  debts: readonly PayoffDebt[];
  budget: number | null;
  /** When set, the month-by-month plan for this order is shown too. */
  detail?: PayoffOrder;
}

export function PayoffResults({ debts, budget, detail }: PayoffResultsProps) {
  if (budget === null) {
    return (
      <EmptyPanel title="Enter a monthly budget">
        Add the amount you can pay each month to compare payoff orders.
      </EmptyPanel>
    );
  }
  const plan = planPayoff(debts, budget, detail ?? "avalanche");
  if (plan.status === "below-minimums") {
    return (
      <EmptyPanel title="This budget is below your minimum payments">
        Your minimum payments add up to {formatDollars(plan.minimumNeeded)} a
        month. If you cannot meet them, contact your lenders before a payment is
        due.
      </EmptyPanel>
    );
  }
  return (
    <>
      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Compare payoff orders</h2>
        <p className={`mt-1 ${BODY_CLASS}`}>
          An estimate from the figures above. It assumes fixed rates, no fees and
          no new spending.
        </p>
        <ScrollTable label="Payoff order comparison">
          <thead>
            <tr className={ROW}>
              <th scope="col" className={HEAD_CELL}>Order</th>
              <th scope="col" className={HEAD_CELL}>Time to pay off</th>
              <th scope="col" className={HEAD_CELL}>Estimated interest</th>
              <th scope="col" className={HEAD_CELL}>How it works</th>
            </tr>
          </thead>
          <tbody>
            {PAYOFF_ORDERS.map((order) => (
              <OrderRow key={order.id} order={order} debts={debts} budget={budget} />
            ))}
          </tbody>
        </ScrollTable>
      </section>
      {detail && plan.status === "cleared" && <MonthTable months={plan.months} />}
    </>
  );
}
