/**
 * Goal Planning Service
 *
 * Intelligent financial goal planning with:
 * - Multiple goal types (emergency fund, debt payoff, savings, investment, etc.)
 * - Milestone tracking and progress visualization
 * - Timeline simulation and achievement predictions
 * - Automatic goal adjustments based on financial changes
 * - AI-powered recommendations
 */

import { z } from "zod";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { getModelRouter, TaskType } from "@/lib/model-router";
import { financialContextEngine } from "./financial-context-engine";
import { goalTypeColumns, goalTypeFromRow } from "./goal-columns";
import { FinancialContext } from "./types/financial-context.types";
import {
  GoalType,
  GoalStatus,
  FinancialGoalPlan,
  GoalMilestone,
  GoalAdjustment,
  GoalSimulation,
  GoalScenario,
  CreateGoalPlanRequest,
  SimulateGoalRequest,
} from "./types/ai-coach.types";

// ============================================================================
// CONSTANTS
// ============================================================================

const DEFAULT_MILESTONES = [
  {
    percentage: 25,
    name: "25% Complete",
    celebrationMessage: "Great start! Keep going!",
  },
  {
    percentage: 50,
    name: "Halfway There!",
    celebrationMessage: "Amazing! You're halfway to your goal!",
  },
  {
    percentage: 75,
    name: "75% Complete",
    celebrationMessage: "Almost there! The finish line is in sight!",
  },
  {
    percentage: 100,
    name: "Goal Achieved!",
    celebrationMessage: "Congratulations! You've reached your goal! ",
  },
];

// ============================================================================
// GOAL PLANNER CLASS
// ============================================================================

class GoalPlanner {
  /**
   * Create a new financial goal plan
   */
  async createGoalPlan(
    request: CreateGoalPlanRequest,
  ): Promise<FinancialGoalPlan> {
    const {
      userId,
      type,
      name,
      description,
      targetAmount,
      targetDate,
      currentAmount = 0,
      priority = 3,
      withAdvice = true,
    } = request;

    // Get user's financial context for recommendations
    const context = await financialContextEngine.getFinancialContext(userId);

    // Calculate suggested contribution
    const monthsToGoal = this.calculateMonthsToDate(targetDate);
    const startDate = new Date();
    const suggestedContribution =
      Math.max(0, targetAmount - currentAmount) / Math.max(monthsToGoal, 1);
    const progress = (currentAmount / targetAmount) * 100;
    const milestones = this.markMilestones(
      this.createMilestones(targetAmount),
      progress,
    );
    const status = this.calculateGoalStatus(
      currentAmount,
      targetAmount,
      targetDate,
      startDate,
    );

    // Generate AI recommendations
    const aiRecommendations = withAdvice
      ? await this.generateAIRecommendations(
          type,
          targetAmount,
          monthsToGoal,
          context,
        )
      : [];

    const goalPlan: FinancialGoalPlan = {
      id: crypto.randomUUID(),
      userId,
      type,
      name,
      description,
      targetAmount,
      currentAmount,
      startingAmount: currentAmount,
      targetDate,
      startDate,
      projectedCompletionDate: targetDate,
      progress,
      status,
      milestones,
      // Zero means the user has not said what they put in each month.
      monthlyContribution: request.monthlyContribution ?? 0,
      suggestedContribution,
      contributionFrequency: "monthly",
      linkedAccountId: request.linkedAccountId,
      autoSaveEnabled: request.autoSaveEnabled || false,
      aiRecommendations,
      adjustmentSuggestions: [],
      riskFactors: this.identifyRiskFactors(
        context,
        targetAmount,
        monthsToGoal,
      ),
      priority,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Save to database
    await this.saveGoalToDatabase(goalPlan);

    return goalPlan;
  }

  /**
   * Get all goals for a user
   */
  async getUserGoals(userId: string): Promise<FinancialGoalPlan[]> {
    const supabase = getServiceRoleClient();
    const { data, error } = await supabase
      .from("financial_goals")
      .select("*")
      .eq("user_id", userId)
      .order("priority", { ascending: false });

    if (error) {
      // An empty list would tell the user they have no goals.
      throw new Error("Could not load goals", { cause: error });
    }

    return (data || [])
      .filter((row) => row.status !== "cancelled")
      .map((row) => this.mapDatabaseRowToGoal(row));
  }

  /**
   * Update goal progress
   */
  async updateGoalProgress(
    userId: string,
    goalId: string,
    newAmount: number,
  ): Promise<FinancialGoalPlan | null> {
    const supabase = getServiceRoleClient();

    // Fetch current goal
    const { data: goal, error: fetchError } = await supabase
      .from("financial_goals")
      .select("*")
      .eq("id", goalId)
      .eq("user_id", userId)
      .single();

    if (fetchError || !goal) return null;

    const mappedGoal = this.mapDatabaseRowToGoal(goal);
    const progress = (newAmount / mappedGoal.targetAmount) * 100;
    const status = this.calculateGoalStatus(
      newAmount,
      mappedGoal.targetAmount,
      mappedGoal.targetDate,
      mappedGoal.startDate,
    );
    const updatedMilestones = this.markMilestones(
      mappedGoal.milestones,
      progress,
    );

    // PACE IS NOT LIFECYCLE, and writing one into the other's column made every
    // call to this method fail.
    //
    // calculateGoalStatus returns how the goal is TRACKING — "on_track",
    // "behind", "ahead", "not_started", "completed". financial_goals.status
    // stores its LIFECYCLE and is constrained to active | completed | paused |
    // cancelled. Only "completed" is a member of both sets, so every update for
    // a goal that had not yet finished was rejected by Postgres:
    //
    //   ERROR: new row for relation "financial_goals" violates check
    //   constraint "financial_goals_status_check"  (DETAIL: … on_track …)
    //
    // The error was swallowed — the method returns null on updateError — so the
    // three routes that call it (goals/[id] PATCH, goals/[id]/contribute,
    // ai/financial-coach/goals/[goalId]) reported a failure with no reason, and
    // goal progress has never been updatable through any of them.
    //
    // So the lifecycle column is only written when the goal has genuinely
    // finished; otherwise it is left alone. The pace value is still returned to
    // the caller below, because it is useful — it just is not this column's.
    //
    // A corrected total can also take a finished goal back below its target.
    const reopened =
      mappedGoal.status === "completed" && status !== "completed";
    const lifecycleUpdate =
      status === "completed"
        ? { status: "completed" as const }
        : reopened
          ? { status: "active" as const }
          : {};

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: updateError } = await (supabase as any)
      .from("financial_goals")
      .update({
        current_amount: newAmount,
        ...lifecycleUpdate,
        milestones: updatedMilestones,
        updated_at: new Date().toISOString(),
      })
      .eq("id", goalId)
      .eq("user_id", userId);

    if (updateError) {
      // Logged rather than silently returned as null. The whole reason this bug
      // survived is that the caller could not see why the write failed.
      console.error("Failed to update goal progress:", updateError);
      return null;
    }

    return {
      ...mappedGoal,
      currentAmount: newAmount,
      progress,
      status,
      milestones: updatedMilestones,
      updatedAt: new Date(),
    };
  }

  /**
   * Simulate different goal scenarios
   */
  async simulateGoal(request: SimulateGoalRequest): Promise<GoalSimulation> {
    const { goalId, userId, scenarios: scenarioParams } = request;

    // Get the goal. The `user_id` filter is load-bearing, not defensive: this
    // runs on the service-role client, which bypasses RLS, so without it any
    // authenticated caller could simulate — and thereby read the target and
    // current amounts of — any other user's goal by its id. Matches the
    // scoping every other method on this class already uses.
    const supabase = getServiceRoleClient();
    const { data: goalData } = await supabase
      .from("financial_goals")
      .select("*")
      .eq("id", goalId)
      .eq("user_id", userId)
      .single();

    if (!goalData) {
      throw new Error("Goal not found");
    }

    const goal = this.mapDatabaseRowToGoal(goalData);
    const remainingAmount = goal.targetAmount - goal.currentAmount;

    const scenarios: GoalScenario[] = scenarioParams.map((param, idx) => {
      const monthsToComplete = remainingAmount / param.monthlyContribution;
      const completionDate = new Date();
      completionDate.setMonth(
        completionDate.getMonth() + Math.ceil(monthsToComplete),
      );

      return {
        id: `scenario_${idx}`,
        name: `Scenario ${idx + 1}: $${param.monthlyContribution}/month`,
        monthlyContribution: param.monthlyContribution,
        projectedCompletionDate: param.targetDate || completionDate,
        totalContributions: remainingAmount,
        probabilityOfSuccess: this.calculateSuccessProbability(
          param.monthlyContribution,
          goal.suggestedContribution,
        ),
        assumptions: [
          "Consistent monthly contributions",
          "No withdrawals from goal",
          "No change in financial situation",
        ],
      };
    });

    // Recommend the scenario closest to suggested contribution
    const recommended = scenarios.reduce((best, current) =>
      Math.abs(current.monthlyContribution - goal.suggestedContribution) <
      Math.abs(best.monthlyContribution - goal.suggestedContribution)
        ? current
        : best,
    );

    return {
      goalId,
      scenarios,
      recommendedScenario: recommended.id,
    };
  }

  /**
   * Get goal adjustment suggestions based on current progress
   */
  async getAdjustmentSuggestions(
    userId: string,
    goalId: string,
  ): Promise<GoalAdjustment[]> {
    const goals = await this.getUserGoals(userId);
    const goal = goals.find((g) => g.id === goalId);

    // With no date there is no schedule to be behind.
    if (!goal?.targetDate) return [];

    const adjustments: GoalAdjustment[] = [];
    const monthsRemaining = this.calculateMonthsToDate(goal.targetDate);
    const requiredMonthly =
      (goal.targetAmount - goal.currentAmount) / Math.max(monthsRemaining, 1);

    // Behind schedule - suggest increasing contribution
    if (
      goal.status === "behind" &&
      requiredMonthly > goal.monthlyContribution * 1.2
    ) {
      adjustments.push({
        type: "increase_contribution",
        reason: "You're behind schedule on this goal",
        suggestedValue: requiredMonthly,
        impact: `Increasing to $${requiredMonthly.toFixed(0)}/month will get you back on track`,
      });
    }

    // Very behind - suggest extending timeline
    if (
      goal.status === "behind" &&
      requiredMonthly > goal.monthlyContribution * 2
    ) {
      const newMonths =
        (goal.targetAmount - goal.currentAmount) / goal.monthlyContribution;
      const newDate = new Date();
      newDate.setMonth(newDate.getMonth() + Math.ceil(newMonths));

      adjustments.push({
        type: "extend_timeline",
        reason: "Current pace requires a longer timeline",
        suggestedValue: newMonths,
        impact: `Extend target date to ${newDate.toLocaleDateString()} with current contribution`,
      });
    }

    return adjustments;
  }

  // ============================================================================
  // PRIVATE HELPER METHODS
  // ============================================================================

  private calculateMonthsToDate(targetDate: Date): number {
    const now = new Date();
    const target = new Date(targetDate);
    return Math.max(
      1,
      (target.getFullYear() - now.getFullYear()) * 12 +
        (target.getMonth() - now.getMonth()),
    );
  }

  private calculateGoalStatus(
    currentAmount: number,
    targetAmount: number,
    targetDate: Date | null,
    startDate: Date,
  ): GoalStatus {
    if (currentAmount >= targetAmount) return "completed";
    if (currentAmount === 0) return "not_started";
    if (!targetDate) return "on_track";

    const progress = currentAmount / targetAmount;
    const timeElapsed = this.calculateTimeElapsed(startDate, targetDate);
    if (progress >= timeElapsed + 0.1) return "ahead";
    if (progress >= timeElapsed - 0.1) return "on_track";
    return "behind";
  }

  /** Share of the goal's own time span already used, from 0 to 1. */
  private calculateTimeElapsed(startDate: Date, targetDate: Date): number {
    const totalDuration = targetDate.getTime() - startDate.getTime();
    if (totalDuration <= 0) return 1;
    const elapsed = Date.now() - startDate.getTime();
    return Math.min(1, Math.max(0, elapsed / totalDuration));
  }

  private markMilestones(
    milestones: GoalMilestone[],
    progress: number,
  ): GoalMilestone[] {
    return milestones.map((m) => {
      const isAchieved = progress >= m.targetPercentage;
      return {
        ...m,
        isAchieved,
        achievedDate: isAchieved ? (m.achievedDate ?? new Date()) : undefined,
      };
    });
  }

  private createMilestones(targetAmount: number): GoalMilestone[] {
    return DEFAULT_MILESTONES.map((m, idx) => ({
      id: `milestone_${idx}`,
      name: m.name,
      targetAmount: targetAmount * (m.percentage / 100),
      targetPercentage: m.percentage,
      isAchieved: false,
      celebrationMessage: m.celebrationMessage,
    }));
  }

  private calculateSuccessProbability(
    contribution: number,
    suggested: number,
  ): number {
    const ratio = contribution / suggested;
    if (ratio >= 1.2) return 95;
    if (ratio >= 1) return 85;
    if (ratio >= 0.8) return 70;
    if (ratio >= 0.6) return 50;
    return 30;
  }

  private identifyRiskFactors(
    context: FinancialContext,
    targetAmount: number,
    months: number,
  ): string[] {
    const risks: string[] = [];
    const requiredMonthly = targetAmount / months;

    if (requiredMonthly > context.transactions.netCashFlow) {
      risks.push("Monthly contribution exceeds current savings capacity");
    }
    if (context.debts.debtToIncomeRatio > 40) {
      risks.push("High debt-to-income ratio may impact ability to save");
    }
    if (
      context.accounts.totalSavings <
      context.transactions.totalExpenses * 3
    ) {
      risks.push(
        "Limited emergency fund - unexpected expenses may derail goal",
      );
    }

    return risks;
  }

  private async generateAIRecommendations(
    goalType: GoalType,
    targetAmount: number,
    months: number,
    context: FinancialContext,
  ): Promise<string[]> {
    try {
      const prompt = `Generate 3 specific, actionable tips for achieving a ${goalType} goal of $${targetAmount} in ${months} months. User has: income $${context.transactions.totalIncome}/month, savings $${context.accounts.totalSavings}. Be concise.`;

      const response = await getModelRouter().complete(
        TaskType.FINANCIAL_ADVICE,
        [
          {
            role: "system",
            content:
              "You are a financial advisor. Provide brief, actionable tips. Respond with a JSON array of 3 strings.",
          },
          { role: "user", content: prompt },
        ],
        { temperature: 0.3, max_tokens: 500 },
      );

      const content = response.choices[0]?.message?.content || "";
      const match = content.match(/\[[\s\S]*\]/);
      return match ? z.array(z.string()).parse(JSON.parse(match[0])) : [];
    } catch (error) {
      // Tips are optional. Stock ones are not passed off as advice.
      console.error("Could not generate goal tips:", error);
      return [];
    }
  }

  private async saveGoalToDatabase(goal: FinancialGoalPlan): Promise<void> {
    const supabase = getServiceRoleClient();
    // idor-audit: pk-owner-checked — INSERT writes `user_id` from the caller-supplied id; there is no prior row to filter on
    const { error } = await supabase.from("financial_goals").insert({
      id: goal.id,
      user_id: goal.userId,
      ...goalTypeColumns(goal.type),
      name: goal.name,
      description: goal.description,
      target_amount: goal.targetAmount,
      current_amount: goal.currentAmount,
      start_date: goal.startDate.toISOString(),
      target_date: goal.targetDate?.toISOString() ?? null,
      auto_save_enabled: goal.autoSaveEnabled,
      linked_account_id: goal.linkedAccountId,
      priority: goal.priority,
      // The lifecycle, not the pace: see updateGoalProgress.
      status: goal.status === "completed" ? "completed" : "active",
      milestones: goal.milestones,
      ai_recommendations: goal.aiRecommendations,
      metadata: {
        monthly_contribution: goal.monthlyContribution,
        starting_amount: goal.startingAmount,
      },
    });
    if (error) {
      throw new Error("Could not save the goal", { cause: error });
    }
  }

  private mapDatabaseRowToGoal(
    row: Record<string, unknown>,
  ): FinancialGoalPlan {
    const targetAmount = Number(row.target_amount);
    const currentAmount = Number(row.current_amount);
    const startDate = new Date((row.start_date ?? row.created_at) as string);
    // The column is nullable, and new Date(null) is 1970, not "no date".
    const targetDate = row.target_date
      ? new Date(row.target_date as string)
      : null;
    const metadata = (row.metadata ?? {}) as Record<string, unknown>;
    const isFixed = row.status === "completed" || row.status === "paused";

    return {
      id: row.id as string,
      userId: row.user_id as string,
      type: goalTypeFromRow(row),
      name: row.name as string,
      description: row.description as string,
      targetAmount,
      currentAmount,
      startingAmount: Number(metadata.starting_amount) || 0,
      targetDate,
      startDate,
      projectedCompletionDate: targetDate ?? undefined,
      progress: targetAmount > 0 ? (currentAmount / targetAmount) * 100 : 0,
      status: isFixed
        ? (row.status as GoalStatus)
        : this.calculateGoalStatus(
            currentAmount,
            targetAmount,
            targetDate,
            startDate,
          ),
      milestones: (row.milestones as GoalMilestone[]) || [],
      monthlyContribution: Number(metadata.monthly_contribution) || 0,
      suggestedContribution: targetDate
        ? Math.max(0, targetAmount - currentAmount) /
          this.calculateMonthsToDate(targetDate)
        : 0,
      contributionFrequency: "monthly",
      linkedAccountId: row.linked_account_id as string,
      autoSaveEnabled: row.auto_save_enabled as boolean,
      aiRecommendations: (row.ai_recommendations as string[]) || [],
      adjustmentSuggestions: [],
      riskFactors: [],
      priority: Number(row.priority) || 3,
      createdAt: new Date(row.created_at as string),
      updatedAt: new Date(row.updated_at as string),
    };
  }
}

// ============================================================================
// EXPORT
// ============================================================================

// Export both class and instance for testing
export { GoalPlanner };
export const goalPlanner = new GoalPlanner();
export default goalPlanner;
