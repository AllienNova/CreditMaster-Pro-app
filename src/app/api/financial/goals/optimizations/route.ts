import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withPermission } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import { summariseGoals, type GoalInput } from "@/lib/goals/goal-projection";

/**
 * GET /api/financial/goals/optimizations
 *
 * Projections for the caller's own savings goals.
 *
 * This route read nothing and returned a fixed object: an "Emergency Fund"
 * and a "Vacation Fund" nobody had created, a "Round Up Purchases" rule
 * estimated at $45 a month, and an 85% probability of achieving a goal that
 * did not exist.
 *
 * It now reads `financial_goals` and does the arithmetic those goals support:
 * how long the target takes at the current contribution, and what monthly
 * contribution would land on the date the user chose.
 *
 * **`probability`, `confidence` and `riskFactors` are gone, not emptied.**
 * "85% likely to achieve" and "Irregular income patterns" need a model of the
 * user's income stability and follow-through that this system does not have.
 * A date computed from a division is honest; a probability attached to it is
 * not, and dropping the fields is clearer than shipping them as null.
 */

const UNSUPPORTED = ["probability", "confidence", "riskFactors"] as const;

type GoalRow = {
  id: string;
  name: string | null;
  target_amount: number | string | null;
  current_amount: number | string | null;
  target_date: string | null;
  auto_save_enabled: boolean | null;
  auto_save_amount: number | string | null;
  auto_save_frequency: string | null;
  status: string | null;
};

const num = (v: number | string | null | undefined): number => {
  if (v === null || v === undefined) return 0;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

function toGoalInput(row: GoalRow): GoalInput {
  return {
    id: row.id,
    name: row.name ?? "Untitled goal",
    targetAmount: num(row.target_amount),
    currentAmount: num(row.current_amount),
    targetDate: row.target_date,
    autoSaveEnabled: row.auto_save_enabled,
    autoSaveAmount: row.auto_save_amount === null ? null : num(row.auto_save_amount),
    autoSaveFrequency: row.auto_save_frequency,
    status: row.status,
  };
}

export const GET = withPermission(
  "financial:read",
  async (_request: NextRequest, user: AuthedUser) => {
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
      );

      const { data, error } = await supabase
        .from("financial_goals")
        .select(
          "id, name, target_amount, current_amount, target_date, auto_save_enabled, auto_save_amount, auto_save_frequency, status",
        )
        .eq("user_id", user.id);

      // A failed read is not "no goals". Zeroes here would render as a user
      // who has set nothing up, which is a different thing entirely.
      if (error) {
        throw new Error(`Failed to load goals: ${error.message}`);
      }

      const rows = (data ?? []) as GoalRow[];

      // A goal with no positive target has nothing to project against, and
      // coercing a null target to 0 makes `remaining` 0 — which marks the
      // goal COMPLETE and drops it from every list without a word. The column
      // is `DECIMAL(15,2) NOT NULL CHECK (target_amount > 0)`, so this only
      // fires on unexpected data; when it does it is counted, not disguised
      // as a finished goal.
      const usable = rows.filter((row) => num(row.target_amount) > 0);
      const goals = usable.map(toGoalInput);
      const summary = summariseGoals(goals);

      return NextResponse.json({
        success: true,
        data: {
          autoSaveEnabled: summary.autoSaveEnabled,
          totalAutoSavings: summary.totalMonthlyAutoSave,

          // One rule per goal that actually has auto-save configured. The
          // amount is what the user set, normalised to a month — not an
          // "estimated monthly savings" figure invented for the display.
          autoSaveRules: summary.projections
            .filter((p) => p.currentContribution !== null)
            // No `isActive` flag: this list is built from goals that have a
            // usable contribution configured, so every entry is active by
            // construction. A constant `true` field invites a filter that
            // can never do anything.
            .map((p) => ({
              id: p.goalId,
              name: p.goalName,
              linkedGoalId: p.goalId,
              linkedGoalName: p.goalName,
              monthlyAmount: p.currentContribution,
            })),

          // Arithmetic on the goal's own numbers.
          optimizations: summary.projections
            .filter((p) => !p.complete)
            .map((p) => ({
              goalId: p.goalId,
              goalName: p.goalName,
              currentContribution: p.currentContribution,
              requiredContribution: p.requiredContribution,
              projectedCompletion: p.projectedCompletion,
              targetDate: p.targetDate,
              monthsAtCurrentRate: p.monthsAtCurrentRate,
              monthsBehind: p.monthsBehind,
            })),

          behindSchedule: summary.behindSchedule.map((p) => ({
            goalId: p.goalId,
            goalName: p.goalName,
            monthsBehind: p.monthsBehind,
            requiredContribution: p.requiredContribution,
          })),
        },
        _meta: {
          generatedAt: new Date().toISOString(),
          goalsAnalyzed: goals.length,
          goalsSkippedNoTarget: rows.length - usable.length,
          dataSourcesUsed: ["financial_goals"],
          unsupportedFields: UNSUPPORTED,
          unsupportedReason:
            "A probability of achieving a goal needs a model of income stability and follow-through that this system does not have. Dates here are arithmetic on the contribution actually configured.",
        },
      });
    } catch (error) {
      // Message and name only. The raw error can carry a connection string or
      // a row fragment, and this goes wherever the platform ships logs.
      console.error("Error building goal optimizations:", {
        name: error instanceof Error ? error.name : "UnknownError",
        message: error instanceof Error ? error.message : String(error),
      });

      // 503, not 200. The read failed, and an HTTP success would make the
      // failure invisible to monitoring. `degraded` tells the client to say
      // so rather than render the empty body as a user with no goals; the
      // empty body is there so a client that ignores the flag still cannot
      // show invented figures.
      return NextResponse.json(
        {
          degraded: true,
          success: false,
          error: "Goal projections are temporarily unavailable",
          data: {
            autoSaveEnabled: false,
            totalAutoSavings: 0,
            autoSaveRules: [],
            optimizations: [],
            behindSchedule: [],
          },
          _meta: {
            generatedAt: new Date().toISOString(),
            fallback: true,
            unsupportedFields: UNSUPPORTED,
          },
        },
        { status: 503 },
      );
    }
  },
);
