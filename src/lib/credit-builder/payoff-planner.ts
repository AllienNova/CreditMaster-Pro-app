/**
 * Plans how long a set of debts takes to clear on a fixed monthly budget.
 * Interest is added monthly at a twelfth of the APR, minimums are paid first,
 * and what is left goes to the debts in the chosen order.
 */

export type PayoffOrder = "avalanche" | "snowball" | "cards-first";

export interface PayoffDebt {
  id: string;
  name: string;
  type: string;
  balance: number;
  minimumPayment: number;
  apr: number;
}

export interface PayoffMonth {
  month: number;
  payments: { id: string; name: string; amount: number }[];
  remaining: number;
}

export type PayoffPlan =
  | { status: "cleared"; months: PayoffMonth[]; totalInterest: number }
  | { status: "below-minimums"; minimumNeeded: number }
  | { status: "never-clears" };

const MONTHS_PER_YEAR = 12;
/** Fifty years. A plan longer than this is treated as never clearing. */
const MAX_MONTHS = 600;
/** Balances under half a cent are rounding residue, not debt. */
const SETTLED = 0.005;

const byApr = (a: PayoffDebt, b: PayoffDebt) => b.apr - a.apr;
const isCard = (debt: PayoffDebt) => debt.type === "credit_card";

const COMPARE: Record<PayoffOrder, (a: PayoffDebt, b: PayoffDebt) => number> = {
  avalanche: byApr,
  snowball: (a, b) => a.balance - b.balance,
  "cards-first": (a, b) =>
    Number(isCard(b)) - Number(isCard(a)) || byApr(a, b),
};

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Pays one month: minimums in order, then the rest in order. */
function payMonth(
  debts: PayoffDebt[],
  budget: number,
): Map<string, number> {
  const paid = new Map(debts.map((debt) => [debt.id, 0]));
  let left = budget;
  const pay = (debt: PayoffDebt, limit: number) => {
    const already = paid.get(debt.id) ?? 0;
    const amount = Math.max(0, Math.min(limit, debt.balance - already, left));
    paid.set(debt.id, already + amount);
    left -= amount;
  };
  debts.forEach((debt) => pay(debt, debt.minimumPayment));
  debts.forEach((debt) => pay(debt, left));
  return paid;
}

const addInterest = (debt: PayoffDebt): PayoffDebt => ({
  ...debt,
  balance: debt.balance * (1 + debt.apr / 100 / MONTHS_PER_YEAR),
});

export function planPayoff(
  debts: readonly PayoffDebt[],
  budget: number,
  order: PayoffOrder,
): PayoffPlan {
  let open = debts.filter((debt) => debt.balance > SETTLED).sort(COMPARE[order]);
  const minimumNeeded = sum(open.map((debt) => debt.minimumPayment));
  if (budget < minimumNeeded) return { status: "below-minimums", minimumNeeded };

  const months: PayoffMonth[] = [];
  let totalInterest = 0;
  while (open.length > 0) {
    if (months.length === MAX_MONTHS) return { status: "never-clears" };
    const before = sum(open.map((debt) => debt.balance));
    const owed = open.map(addInterest);
    totalInterest += sum(owed.map((debt) => debt.balance)) - before;
    const paid = payMonth(owed, budget);
    open = owed
      .map((debt) => ({
        ...debt,
        balance: debt.balance - (paid.get(debt.id) ?? 0),
      }))
      .filter((debt) => debt.balance > SETTLED);
    months.push({
      month: months.length + 1,
      payments: owed.map((debt) => ({
        id: debt.id,
        name: debt.name,
        amount: paid.get(debt.id) ?? 0,
      })),
      remaining: sum(open.map((debt) => debt.balance)),
    });
  }
  return { status: "cleared", months, totalInterest };
}

export function formatMonths(months: number): string {
  const years = Math.floor(months / MONTHS_PER_YEAR);
  const rest = months % MONTHS_PER_YEAR;
  const parts = [
    years > 0 ? `${years} year${years === 1 ? "" : "s"}` : "",
    rest > 0 ? `${rest} month${rest === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  return parts.join(" ") || "0 months";
}
