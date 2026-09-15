import { z } from "zod";

export const incomeHistoryMonthsSchema = z.enum(["3", "6", "12"]);
export type IncomeHistoryMonths = z.infer<typeof incomeHistoryMonthsSchema>;

const centsSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const incomeHistorySchema = z.object({
  startDate: dateSchema,
  endDateExclusive: dateSchema,
  totalCents: centsSchema,
  averageMonthlyCents: centsSchema,
  projectedAnnualCents: centsSchema,
  sources: z.array(
    z.object({
      name: z.string().min(1),
      totalCents: centsSchema,
      paymentCount: z.number().int().positive(),
      lastReceived: dateSchema,
    }),
  ),
  months: z
    .array(
      z.object({
        month: z.string().regex(/^\d{4}-\d{2}$/),
        totalCents: centsSchema,
      }),
    )
    .min(3)
    .max(12),
});
export type IncomeHistory = z.infer<typeof incomeHistorySchema>;

export interface IncomeHistoryTransaction {
  date: string;
  amount: number;
  name: string | null;
  merchant_name: string | null;
  category: string[] | null;
  is_pending: boolean | null;
}

// Plaid's legacy categories identify income explicitly. A negative transaction
// alone can be a refund or an internal transfer and must not be called income.
const INCOME_CATEGORIES = new Set([
  "income",
  "payroll",
  "salary",
  "wages",
  "dividends",
  "interest income",
  "retirement pension",
  "unemployment",
  "tax refund",
  "income_wages",
  "income_dividends",
  "income_interest_earned",
  "income_retirement_pension",
  "income_tax_refund",
  "income_unemployment",
  "income_other_income",
]);

export function incomeHistoryWindow(
  months: IncomeHistoryMonths,
  now = new Date(),
) {
  const count = Number(months);
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const start = new Date(
    Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - count, 1),
  );
  return {
    startDate: start.toISOString().slice(0, 10),
    endDateExclusive: end.toISOString().slice(0, 10),
  };
}

function safeSum(left: number, right: number): number {
  const result = left + right;
  if (!Number.isSafeInteger(result))
    throw new Error("Income total exceeds supported precision");
  return result;
}

export function summarizeIncomeHistory(
  transactions: IncomeHistoryTransaction[],
  months: IncomeHistoryMonths,
  now = new Date(),
): IncomeHistory {
  const window = incomeHistoryWindow(months, now);
  const monthlyTotals = new Map<string, number>();
  const start = new Date(`${window.startDate}T00:00:00Z`);
  for (let index = 0; index < Number(months); index++) {
    const date = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1),
    );
    monthlyTotals.set(date.toISOString().slice(0, 7), 0);
  }
  const sources = new Map<string, IncomeHistory["sources"][number]>();
  let totalCents = 0;
  for (const transaction of transactions) {
    if (
      transaction.is_pending !== false ||
      transaction.amount >= 0 ||
      transaction.date < window.startDate ||
      transaction.date >= window.endDateExclusive ||
      !transaction.category?.some((category) =>
        INCOME_CATEGORIES.has(category.trim().toLowerCase()),
      )
    )
      continue;
    if (!Number.isFinite(transaction.amount))
      throw new Error("Invalid income amount");
    const cents = Math.round(Math.abs(transaction.amount) * 100);
    if (
      !Number.isSafeInteger(cents) ||
      cents <= 0 ||
      Number(Math.abs(transaction.amount).toFixed(2)) !==
        Math.abs(transaction.amount)
    ) {
      throw new Error("Invalid income amount");
    }
    const month = transaction.date.slice(0, 7);
    if (!monthlyTotals.has(month)) throw new Error("Invalid income date");
    const name =
      transaction.merchant_name?.trim() ||
      transaction.name?.trim() ||
      "Unspecified income source";
    const source = sources.get(name) ?? {
      name,
      totalCents: 0,
      paymentCount: 0,
      lastReceived: transaction.date,
    };
    source.totalCents = safeSum(source.totalCents, cents);
    source.paymentCount += 1;
    if (transaction.date > source.lastReceived)
      source.lastReceived = transaction.date;
    sources.set(name, source);
    monthlyTotals.set(month, safeSum(monthlyTotals.get(month)!, cents));
    totalCents = safeSum(totalCents, cents);
  }
  const averageMonthlyCents = Math.round(totalCents / Number(months));
  // Project from the unrounded average to avoid multiplying rounding error.
  const projectedAnnualCents = Math.round(totalCents * (12 / Number(months)));
  return incomeHistorySchema.parse({
    ...window,
    totalCents,
    averageMonthlyCents,
    projectedAnnualCents,
    sources: [...sources.values()].sort(
      (a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name),
    ),
    months: [...monthlyTotals].map(([month, amount]) => ({
      month,
      totalCents: amount,
    })),
  });
}
