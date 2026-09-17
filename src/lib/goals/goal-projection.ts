/**
 * Savings-goal projections.
 *
 * ## Arithmetic, not forecasting
 *
 * "At $200 a month you reach a $10,000 target in 39 months" is a division, and
 * stating it is honest. "There is an 85% probability you will achieve this
 * goal" is a claim about the future that nothing here can support — it needs a
 * model of the user's income stability, spending volatility and follow-through,
 * none of which exist in this system.
 *
 * So this module computes dates and required contributions, and returns no
 * probability and no confidence. The route it supports used to return both,
 * along with risk factors like "Irregular income patterns", to every user from
 * a hardcoded object.
 *
 * Everything below is derived from `financial_goals`: target amount, current
 * amount, target date, and the auto-save amount and frequency.
 *
 * ## Amounts here are dollars, deliberately
 *
 * `no-raw-number-on-money-fields` warns on `targetAmount` and `currentAmount`,
 * asking for the `Cents` branded type. That rule guards the Stripe boundary,
 * where an integer-cents amount crossing as dollars cost a real payout
 * (FND-024). Nothing in this module reaches Stripe: `financial_goals` stores
 * `DECIMAL(15,2)` dollars, and the response is rendered with `formatCurrency`,
 * also dollars. Adopting `Cents` would mean converting on read and converting
 * back for display — adding the two unit-crossings the rule exists to prevent,
 * to buy nothing. If goal amounts ever feed a payment, convert at that
 * boundary, not here.
 */

export type SaveFrequency = "daily" | "weekly" | "biweekly" | "monthly" | "quarterly" | "annually";

export interface GoalInput {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate?: string | Date | null;
  autoSaveEnabled?: boolean | null;
  autoSaveAmount?: number | null;
  autoSaveFrequency?: string | null;
  status?: string | null;
}

export interface GoalProjection {
  goalId: string;
  goalName: string;
  targetAmount: number;
  currentAmount: number;
  remaining: number;
  /** Contribution normalised to a monthly figure, or null if none is set. */
  currentContribution: number | null;
  /** When the goal is reached at the current rate. Null if it never is. */
  projectedCompletion: string | null;
  monthsAtCurrentRate: number | null;
  targetDate: string | null;
  /** Monthly contribution needed to land on the target date. Null if none set. */
  requiredContribution: number | null;
  /** Positive when the current rate arrives after the target date. */
  monthsBehind: number | null;
  /**
   * True when a future target date will not be met at the current rate —
   * including when there is no contribution at all, where `monthsBehind` has
   * no finite value but the goal is certain to miss.
   *
   * Kept separate from `monthsBehind > 0` so that "will miss" and "by how
   * long" stay distinguishable. Collapsing them hid every unfunded goal from
   * the behind-schedule list while still listing it under optimizations.
   */
  willMissTargetDate: boolean;
  /** True when the goal is already funded. */
  complete: boolean;
}

export interface GoalOptimizationSummary {
  autoSaveEnabled: boolean;
  totalMonthlyAutoSave: number;
  projections: GoalProjection[];
  /** Goals that will miss their target date at the current contribution. */
  behindSchedule: GoalProjection[];
}

/** Contributions per month, for normalising an auto-save amount. */
const PER_MONTH: Record<SaveFrequency, number> = {
  daily: 30.4375,
  weekly: 4.348,
  biweekly: 2.174,
  monthly: 1,
  quarterly: 1 / 3,
  annually: 1 / 12,
};

const round = (n: number, dp = 2) => {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
};

const toDate = (v: string | Date | null | undefined): Date | null => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

export function normaliseFrequency(value: string | null | undefined): SaveFrequency | null {
  const v = (value ?? "").trim().toLowerCase();
  return v in PER_MONTH ? (v as SaveFrequency) : null;
}

/**
 * An auto-save amount expressed per month.
 *
 * Returns null — not 0 — when auto-save is off or the frequency is unknown,
 * so "no contribution set" stays distinguishable from "contributing nothing".
 */
export function monthlyContribution(goal: GoalInput): number | null {
  if (!goal.autoSaveEnabled) return null;
  const amount = goal.autoSaveAmount;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return null;
  const frequency = normaliseFrequency(goal.autoSaveFrequency);
  if (!frequency) return null;
  return round(amount * PER_MONTH[frequency]);
}

const MS_PER_MONTH = (365.25 / 12) * 24 * 60 * 60 * 1000;

function addMonths(from: Date, months: number): Date {
  return new Date(from.getTime() + months * MS_PER_MONTH);
}

export function projectGoal(goal: GoalInput, now: Date = new Date()): GoalProjection {
  const remaining = round(Math.max(0, goal.targetAmount - goal.currentAmount));
  const complete = remaining <= 0;
  const currentContribution = monthlyContribution(goal);
  const targetDate = toDate(goal.targetDate);

  const monthsAtCurrentRate =
    complete || currentContribution === null || currentContribution <= 0
      ? null
      : round(remaining / currentContribution, 1);

  const projectedCompletion =
    monthsAtCurrentRate === null
      ? complete
        ? now.toISOString()
        : null
      : addMonths(now, monthsAtCurrentRate).toISOString();

  // What it would take to land on the date the user chose. Undefined if they
  // did not choose one, or if the date has already passed.
  let requiredContribution: number | null = null;
  let monthsBehind: number | null = null;
  let willMissTargetDate = false;
  if (targetDate && !complete) {
    const monthsUntilTarget = (targetDate.getTime() - now.getTime()) / MS_PER_MONTH;
    if (monthsUntilTarget > 0) {
      requiredContribution = round(remaining / monthsUntilTarget);
      if (monthsAtCurrentRate === null) {
        // Nothing is going in, so the date will be missed. There is no
        // number of months to report, and inventing one (or reporting 0)
        // would be worse than saying only that it will be missed.
        willMissTargetDate = true;
      } else {
        monthsBehind = round(monthsAtCurrentRate - monthsUntilTarget, 1);
        willMissTargetDate = monthsBehind > 0;
      }
    }
  }

  return {
    goalId: goal.id,
    goalName: goal.name,
    targetAmount: round(goal.targetAmount),
    currentAmount: round(goal.currentAmount),
    remaining,
    currentContribution,
    projectedCompletion,
    monthsAtCurrentRate,
    targetDate: targetDate ? targetDate.toISOString() : null,
    requiredContribution,
    monthsBehind,
    willMissTargetDate,
    complete,
  };
}

export function summariseGoals(
  goals: readonly GoalInput[],
  now: Date = new Date(),
): GoalOptimizationSummary {
  const active = goals.filter(
    (g) => (g.status ?? "active").trim().toLowerCase() !== "cancelled",
  );
  const projections = active.map((g) => projectGoal(g, now));
  const totalMonthlyAutoSave = round(
    projections.reduce((sum, p) => sum + (p.currentContribution ?? 0), 0),
  );

  return {
    autoSaveEnabled: projections.some((p) => p.currentContribution !== null),
    totalMonthlyAutoSave,
    projections,
    behindSchedule: projections.filter((p) => p.willMissTargetDate),
  };
}
