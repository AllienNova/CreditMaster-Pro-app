import { z } from "zod";

/**
 * Adapter between GET /api/financial/spending and the spending analysis screen.
 *
 * WHY THIS EXISTS. The screen declared a `SpendingData` shape the endpoint has
 * never returned. It read `data.byCategory` where the server sends
 * `topCategories`, and `data.byMonth`, which that endpoint does not produce at
 * all. Because the local interface declared both as required, TypeScript
 * asserted they were present and every render crashed on
 * `Cannot read properties of undefined (reading 'slice')` — measured in the
 * dogfood sweep against a live signed-in session. The screen has never worked.
 *
 * The endpoint is not the thing that is wrong: `/dashboard/spending` consumes
 * the same response, uses its real field names, and renders correctly. So the
 * server contract stays and the consumer is adapted to it here, in one place,
 * validated — rather than by spreading optional chaining over the render tree,
 * which hides a contract break instead of reporting it.
 */

export const categorySpendingSchema = z.object({
  category: z.string(),
  amount: z.number(),
  percentage: z.number(),
  transactionCount: z.number().int().nonnegative(),
});

export const merchantSpendingSchema = z.object({
  merchant: z.string(),
  amount: z.number(),
  transactionCount: z.number().int().nonnegative(),
});

/**
 * The server's `SpendingAnalysis` (src/lib/financial/financial-service.ts:67).
 * Arrays default to empty so a new account with no transactions renders an
 * empty state rather than throwing; the scalars are required, because a
 * response missing `totalSpending` is a broken endpoint, not an empty account,
 * and should surface as the screen's error state.
 */
export const spendingAnalysisResponseSchema = z.object({
  totalSpending: z.number(),
  averageDaily: z.number(),
  topCategories: z.array(categorySpendingSchema).default([]),
  topMerchants: z.array(merchantSpendingSchema).default([]),
  comparisonToPreviousMonth: z.number().default(0),
  insights: z.array(z.string()).default([]),
});

export type SpendingAnalysisResponse = z.infer<
  typeof spendingAnalysisResponseSchema
>;

/** One month of the cash-flow response the screen already fetches separately. */
export interface MonthlyFlow {
  month: string;
  monthLabel?: string;
  income: number;
  expenses: number;
}

export interface SpendingCategoryView {
  category: string;
  amount: number;
  percentage: number;
  transactionCount: number;
}

export interface SpendingMerchantView {
  name: string;
  amount: number;
  transactionCount: number;
}

export interface SpendingMonthView {
  month: string;
  amount: number;
}

export interface SpendingView {
  totalSpending: number;
  averageDaily: number;
  averageTransaction: number;
  transactionCount: number;
  byCategory: SpendingCategoryView[];
  byMonth: SpendingMonthView[];
  topMerchants: SpendingMerchantView[];
  insights: string[];
  comparisonToPreviousMonth: number;
  income?: number;
  cashFlow?: number;
}

/**
 * Categories are derived from every transaction in the window, not a top-N
 * slice, so summing their counts gives the window's transaction total. The
 * server exposes no such scalar, and deriving it here is honest where inventing
 * one would not be.
 */
function totalTransactions(categories: SpendingCategoryView[]): number {
  return categories.reduce((sum, c) => sum + c.transactionCount, 0);
}

/**
 * Monthly spending comes from the cash-flow response the screen already loads.
 * Until that request resolves this is an empty array — never undefined, which
 * is the state that crashed the chart.
 */
export function toSpendingView(
  raw: unknown,
  monthly: MonthlyFlow[] = [],
): SpendingView {
  const parsed = spendingAnalysisResponseSchema.parse(raw);
  const byCategory = parsed.topCategories;
  const count = totalTransactions(byCategory);

  const income = monthly.reduce((sum, m) => sum + m.income, 0);
  const expenses = monthly.reduce((sum, m) => sum + m.expenses, 0);

  return {
    totalSpending: parsed.totalSpending,
    averageDaily: parsed.averageDaily,
    transactionCount: count,
    averageTransaction: count > 0 ? parsed.totalSpending / count : 0,
    byCategory,
    byMonth: monthly.map((m) => ({
      month: m.monthLabel ?? m.month,
      amount: m.expenses,
    })),
    topMerchants: parsed.topMerchants.map((m) => ({
      name: m.merchant,
      amount: m.amount,
      transactionCount: m.transactionCount,
    })),
    insights: parsed.insights,
    comparisonToPreviousMonth: parsed.comparisonToPreviousMonth,
    income: monthly.length > 0 ? income : undefined,
    cashFlow: monthly.length > 0 ? income - expenses : undefined,
  };
}
