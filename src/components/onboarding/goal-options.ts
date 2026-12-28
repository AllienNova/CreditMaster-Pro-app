export type GoalCategory =
  | "credit"
  | "spending"
  | "savings"
  | "debt"
  | "investments";

export interface GoalOption {
  id: string;
  icon: string;
  title: string;
  description: string;
  category: GoalCategory;
}

/** Descriptions say what the goal is, never what score or rate it will earn. */
export const GOAL_OPTIONS: GoalOption[] = [
  { id: "buy_home", icon: "home", title: "Buy a home", description: "Get your credit ready before you apply for a mortgage", category: "credit" },
  { id: "buy_car", icon: "truck", title: "Buy a car", description: "Get ready to compare auto loans", category: "credit" },
  { id: "credit_cards", icon: "credit-card", title: "Get a better credit card", description: "Work toward cards that ask for stronger credit", category: "credit" },
  { id: "lower_rates", icon: "banknotes", title: "Lower my interest rates", description: "Look at refinancing or moving existing debt", category: "credit" },
  { id: "remove_negatives", icon: "document-text", title: "Fix report errors", description: "Dispute items that are wrong or out of date", category: "credit" },
  { id: "build_credit", icon: "chart-bar", title: "Build credit history", description: "Start or rebuild a payment record", category: "credit" },
  { id: "emergency_fund", icon: "wallet", title: "Build an emergency fund", description: "Set money aside for surprises", category: "savings" },
  { id: "reduce_subscriptions", icon: "scissors", title: "Cut subscriptions", description: "Find the ones you no longer use", category: "spending" },
  { id: "pay_off_debt", icon: "credit-card", title: "Pay off debt", description: "Choose an order and stick to it", category: "debt" },
  { id: "budget_better", icon: "calculator", title: "Budget better", description: "Set limits and see where money goes", category: "spending" },
  { id: "start_investing", icon: "trending-up", title: "Start investing", description: "Learn the basics and track what you hold", category: "investments" },
  { id: "save_for_retirement", icon: "chart-bar", title: "Save for retirement", description: "Set a target and track it", category: "investments" },
];

export const GOAL_CATEGORIES: Array<{ id: "all" | GoalCategory; label: string }> = [
  { id: "all", label: "All goals" },
  { id: "credit", label: "Credit" },
  { id: "spending", label: "Spending" },
  { id: "savings", label: "Savings" },
  { id: "debt", label: "Debt" },
  { id: "investments", label: "Investing" },
];

export interface ScoreRange {
  id: string;
  label: string;
  description: string;
}

/** Order matters: the calculator compares positions in this list. */
export const SCORE_RANGES: ScoreRange[] = [
  { id: "below_580", label: "Below 580", description: "Poor" },
  { id: "580_669", label: "580-669", description: "Fair" },
  { id: "670_739", label: "670-739", description: "Good" },
  { id: "740_799", label: "740-799", description: "Very good" },
  { id: "800_plus", label: "800+", description: "Excellent" },
];

export const SCORE_UNKNOWN = "unknown";

export const TIMEFRAMES = [
  { id: "3_months", label: "3 months" },
  { id: "6_months", label: "6 months" },
  { id: "12_months", label: "12 months" },
];

export function hasCreditGoal(goalIds: string[]): boolean {
  return GOAL_OPTIONS.some(
    (goal) => goal.category === "credit" && goalIds.includes(goal.id),
  );
}
