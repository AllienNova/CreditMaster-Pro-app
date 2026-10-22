import { Redirect } from "expo-router";

/**
 * /financial/budgets rendered a hardcoded BUDGET_CATEGORIES array as if it
 * were the user's budget, and its rows linked to a /financial/budget-detail
 * screen that does not exist. It was linked from five places. The store-backed
 * budget (GET /api/financial/budgets/summary) is /budgeting; old links land
 * there.
 */
export default function FinancialBudgetsRedirect() {
  return <Redirect href="/budgeting" />;
}
