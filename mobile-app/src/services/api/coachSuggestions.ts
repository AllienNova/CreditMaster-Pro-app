/**
 * Suggestions worked out from the user's own rows: budgets that no longer
 * match spending, and goals that the current contribution will not reach in
 * time. Every figure is arithmetic the server did on stored data.
 */

import { api } from "./client";
import type { ApiResponse } from "./types";

export interface BudgetSuggestion {
  id: string;
  category: string;
  currentAmount: number;
  suggestedAmount: number;
}

export interface GoalProjection {
  goalId: string;
  goalName: string;
  currentContribution: number | null;
  requiredContribution: number | null;
  monthsBehind: number | null;
}

const isPositive = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

export const coachSuggestionsApi = {
  /**
   * The route also returns a confidence score and a "consistently overspent"
   * reason drawn from one period. Neither is supported by the data, so neither
   * leaves this function.
   */
  getBudgetSuggestions: async (): Promise<ApiResponse<BudgetSuggestion[]>> => {
    const res = await api.get<Partial<BudgetSuggestion>[]>(
      "/financial/budgets/adjust",
    );
    if (!res.success || !Array.isArray(res.data)) {
      return { success: false, error: res.error };
    }
    const seen = new Set<string>();
    const data = res.data.flatMap((raw): BudgetSuggestion[] => {
      const { category, currentAmount, suggestedAmount } = raw;
      if (
        !category ||
        seen.has(category) ||
        !isPositive(currentAmount) ||
        !isPositive(suggestedAmount) ||
        currentAmount === suggestedAmount
      ) {
        return [];
      }
      seen.add(category);
      return [
        { id: raw.id ?? category, category, currentAmount, suggestedAmount },
      ];
    });
    return { success: true, data };
  },

  getGoalProjections: async (): Promise<ApiResponse<GoalProjection[]>> => {
    const res = await api.get<{ optimizations?: GoalProjection[] }>(
      "/financial/goals/optimizations",
    );
    if (!res.success || !Array.isArray(res.data?.optimizations)) {
      return { success: false, error: res.error };
    }
    return { success: true, data: res.data.optimizations };
  },
};
