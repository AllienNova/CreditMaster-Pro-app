/**
 * How a goal is written to, and read from, `financial_goals`.
 *
 * The table's vocabulary is narrower than the app's: `type` has no vacation,
 * major purchase or home deposit (those live in `category`), `status` holds a
 * goal's lifecycle and not its pace, and `priority` is a number. Writing the
 * app's words straight into those columns is rejected by the database.
 */

import type { GoalType } from "./types/ai-coach.types";

export const GOAL_TYPES = [
  "emergency_fund",
  "debt_payoff",
  "savings",
  "investment",
  "major_purchase",
  "retirement",
  "education",
  "vacation",
  "home_down_payment",
  "custom",
] as const satisfies readonly GoalType[];

/** Goal types the `type` column refuses, and what is stored there instead. */
const STORED_TYPE: Partial<Record<GoalType, string>> = {
  major_purchase: "custom",
  vacation: "custom",
  home_down_payment: "home_purchase",
};

export function goalTypeColumns(type: GoalType): {
  type: string;
  category: GoalType | null;
} {
  const stored = STORED_TYPE[type];
  return stored ? { type: stored, category: type } : { type, category: null };
}

export function goalTypeFromRow(row: {
  type?: unknown;
  category?: unknown;
}): GoalType {
  const isGoalType = (value: unknown): value is GoalType =>
    GOAL_TYPES.some((type) => type === value);
  if (isGoalType(row.category) && row.category in STORED_TYPE) {
    return row.category;
  }
  if (row.type === "home_purchase") return "home_down_payment";
  return isGoalType(row.type) ? row.type : "custom";
}

/** Higher is more important, which is how the goals list is sorted. */
export const GOAL_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type GoalPriority = (typeof GOAL_PRIORITIES)[number];

export function goalPriorityToNumber(priority: GoalPriority): number {
  return GOAL_PRIORITIES.indexOf(priority) + 1;
}

export function goalPriorityFromRow(value: unknown): GoalPriority | null {
  return GOAL_PRIORITIES[Number(value) - 1] ?? null;
}
