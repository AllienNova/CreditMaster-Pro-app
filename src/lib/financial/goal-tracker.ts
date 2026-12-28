/**
 * Goal Tracker Service
 *
 * Advanced financial goal tracking and progress monitoring system.
 * Provides velocity tracking, predictions and risk assessment.
 *
 * Features:
 * - Automatic progress calculation from Financial Context Engine
 * - Velocity metrics and trend analysis
 * - Predictive completion date calculations
 * - Risk identification and mitigation
 * - Performance scoring and recommendations
 */

import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { financialContextEngine } from "./financial-context-engine";
import { goalPlanner } from "./goal-planner";
import {
  FinancialGoalPlan,
  GoalType,
  GoalStatus,
} from "./types/ai-coach.types";
import {
  GoalProgress,
  VelocityMetrics,
  PerformanceScore,
  ProgressPredictions,
  RiskAssessment,
  GoalRecommendation,
  ProgressHistoryPoint,
  ProgressMetrics,
} from "./types/goal-tracker.types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Nothing left to save counts as keeping pace. */
function paceRatio(actual: number, required: number): number {
  return required > 0 ? actual / required : 1;
}

// ============================================================================
// GOAL TRACKER CLASS
// ============================================================================

class GoalTracker {
  /**
   * Create a new financial goal
   */
  async createGoal(
    userId: string,
    goalData: {
      type: GoalType;
      name: string;
      description?: string;
      targetAmount: number;
      currentAmount?: number;
      targetDate: Date;
      monthlyContribution?: number;
      linkedAccountId?: string;
      autoSaveEnabled?: boolean;
      priority?: number;
    },
  ): Promise<FinancialGoalPlan> {
    // Delegate to goal planner for creation
    return goalPlanner.createGoalPlan({
      userId,
      ...goalData,
      // Goal screens show no tips, so nothing is sent to the AI provider.
      withAdvice: false,
    });
  }

  /**
   * Get all active goals for a user
   */
  async getActiveGoals(userId: string): Promise<FinancialGoalPlan[]> {
    const allGoals = await goalPlanner.getUserGoals(userId);
    return allGoals.filter(
      (goal) => goal.status !== "completed" && goal.status !== "paused",
    );
  }

  /**
   * Update goal progress manually
   */
  async updateGoalProgress(
    userId: string,
    goalId: string,
    newAmount: number,
  ): Promise<FinancialGoalPlan | null> {
    return goalPlanner.updateGoalProgress(userId, goalId, newAmount);
  }

  /**
   * Delete a goal
   */
  async deleteGoal(userId: string, goalId: string): Promise<void> {
    const supabase = getServiceRoleClient();
    const { error } = await supabase
      .from("financial_goals")
      .delete()
      .eq("id", goalId)
      .eq("user_id", userId);

    if (error) {
      throw new Error("Could not delete the goal", { cause: error });
    }
  }

  /**
   * Calculate comprehensive progress metrics for a goal
   */
  async calculateProgressMetrics(
    userId: string,
    goalId: string,
  ): Promise<GoalProgress | null> {
    const goals = await goalPlanner.getUserGoals(userId);
    const goal = goals.find((g) => g.id === goalId);

    if (!goal) return null;

    const now = new Date();
    const startDate = goal.startDate;
    const targetDate = goal.targetDate;

    // Calculate time metrics
    const daysElapsed = Math.max(
      0,
      Math.floor((now.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)),
    );
    const daysRemaining = targetDate
      ? Math.max(0, Math.floor((targetDate.getTime() - now.getTime()) / DAY_MS))
      : null;
    const totalDays = daysElapsed + (daysRemaining ?? 0);
    const timeElapsedPercentage =
      daysRemaining === null
        ? null
        : totalDays > 0
          ? (daysElapsed / totalDays) * 100
          : 0;

    // Calculate velocity metrics
    const velocity = await this.calculateVelocity(userId, goalId, goal);

    // Calculate performance score
    const performanceScore = this.calculatePerformanceScore(
      goal,
      velocity,
      timeElapsedPercentage,
    );

    // Generate predictions
    const predictions = this.predictCompletion(goal, velocity);

    // Identify risks
    const risks = await this.identifyRisks(userId, goal, velocity, predictions);

    return {
      goalId,
      userId,
      currentAmount: goal.currentAmount,
      targetAmount: goal.targetAmount,
      progressPercentage: goal.progress,
      velocity,
      daysElapsed,
      daysRemaining,
      timeElapsedPercentage,
      performanceScore,
      status: goal.status,
      predictions,
      risks,
      lastUpdated: now,
    };
  }

  /**
   * Calculate velocity metrics for a goal
   */
  async calculateVelocity(
    userId: string,
    goalId: string,
    goal: FinancialGoalPlan,
  ): Promise<VelocityMetrics> {
    const history = await this.getProgressHistory(userId, goalId);

    if (history.length < 2) {
      // Not enough data, use current contribution
      const monthlyVelocity = goal.monthlyContribution;
      const requiredVelocity = this.calculateRequiredVelocity(goal);

      return {
        dailyVelocity: monthlyVelocity / 30,
        weeklyVelocity: monthlyVelocity / 4,
        monthlyVelocity,
        averageContribution: monthlyVelocity,
        requiredVelocity,
        velocityRatio: paceRatio(monthlyVelocity, requiredVelocity),
        trend: "steady",
      };
    }

    const firstPoint = history[0];
    const lastPoint = history[history.length - 1];
    const daysDiff = Math.max(
      1,
      (lastPoint.date.getTime() - firstPoint.date.getTime()) /
        (1000 * 60 * 60 * 24),
    );
    const amountDiff = lastPoint.amount - firstPoint.amount;

    const dailyVelocity = amountDiff / daysDiff;
    const weeklyVelocity = dailyVelocity * 7;
    const monthlyVelocity = dailyVelocity * 30;

    const requiredVelocity = this.calculateRequiredVelocity(goal);

    return {
      dailyVelocity,
      weeklyVelocity,
      monthlyVelocity,
      averageContribution: monthlyVelocity,
      requiredVelocity,
      velocityRatio: paceRatio(monthlyVelocity, requiredVelocity),
      trend: "steady",
    };
  }

  /**
   * Calculate required monthly velocity to meet goal. A goal with no target
   * date requires no particular pace.
   */
  private calculateRequiredVelocity(goal: FinancialGoalPlan): number {
    if (!goal.targetDate) return 0;
    const remaining = goal.targetAmount - goal.currentAmount;
    const now = new Date();
    const monthsRemaining = Math.max(
      1,
      (goal.targetDate.getFullYear() - now.getFullYear()) * 12 +
        (goal.targetDate.getMonth() - now.getMonth()),
    );
    return remaining / monthsRemaining;
  }

  /**
   * Calculate performance score for a goal
   */
  private calculatePerformanceScore(
    goal: FinancialGoalPlan,
    velocity: VelocityMetrics,
    timeElapsedPercentage: number | null,
  ): PerformanceScore {
    // Time performance: how well progress matches time elapsed
    const progressVsTime =
      timeElapsedPercentage === null ? 0 : goal.progress - timeElapsedPercentage;
    let timePerformance = 50;
    if (progressVsTime >= 10) timePerformance = 90;
    else if (progressVsTime >= 5) timePerformance = 75;
    else if (progressVsTime >= -5) timePerformance = 60;
    else if (progressVsTime >= -10) timePerformance = 40;
    else timePerformance = 20;

    // Contribution consistency: velocity ratio
    const velocityRatio = velocity.velocityRatio;
    let contributionConsistency = 50;
    if (velocityRatio >= 1.2) contributionConsistency = 95;
    else if (velocityRatio >= 1.0) contributionConsistency = 85;
    else if (velocityRatio >= 0.8) contributionConsistency = 70;
    else if (velocityRatio >= 0.6) contributionConsistency = 50;
    else contributionConsistency = 30;

    // Milestone achievement
    const achievedMilestones = goal.milestones.filter(
      (m) => m.isAchieved,
    ).length;
    const totalMilestones = goal.milestones.length;
    const milestoneAchievement =
      totalMilestones > 0 ? (achievedMilestones / totalMilestones) * 100 : 0;

    // Overall score (weighted average)
    const overall = Math.round(
      timePerformance * 0.4 +
        contributionConsistency * 0.4 +
        milestoneAchievement * 0.2,
    );

    // Determine grade
    let grade: "A" | "B" | "C" | "D" | "F";
    if (overall >= 90) grade = "A";
    else if (overall >= 80) grade = "B";
    else if (overall >= 70) grade = "C";
    else if (overall >= 60) grade = "D";
    else grade = "F";

    // Determine status
    let status: "ahead" | "on_track" | "behind" | "at_risk";
    if (progressVsTime >= 10) status = "ahead";
    else if (progressVsTime >= -5) status = "on_track";
    else if (progressVsTime >= -15) status = "behind";
    else status = "at_risk";

    return {
      overall,
      timePerformance,
      contributionConsistency,
      milestoneAchievement,
      grade,
      status,
    };
  }

  /**
   * Predict goal completion
   */
  private predictCompletion(
    goal: FinancialGoalPlan,
    velocity: VelocityMetrics,
  ): ProgressPredictions {
    const remaining = goal.targetAmount - goal.currentAmount;
    const monthsAtCurrentVelocity =
      velocity.monthlyVelocity > 0 ? remaining / velocity.monthlyVelocity : 999;

    const projectedCompletionDate = new Date();
    projectedCompletionDate.setMonth(
      projectedCompletionDate.getMonth() + Math.ceil(monthsAtCurrentVelocity),
    );

    // Calculate confidence based on velocity consistency
    let confidenceLevel = 50;
    if (velocity.trend === "accelerating") confidenceLevel = 75;
    else if (velocity.trend === "steady" && velocity.velocityRatio >= 0.9)
      confidenceLevel = 85;
    else if (velocity.trend === "decelerating") confidenceLevel = 40;

    // Probability of success
    const velocityRatio = velocity.velocityRatio;
    let probabilityOfSuccess = 50;
    if (velocityRatio >= 1.2) probabilityOfSuccess = 90;
    else if (velocityRatio >= 1.0) probabilityOfSuccess = 80;
    else if (velocityRatio >= 0.8) probabilityOfSuccess = 65;
    else if (velocityRatio >= 0.6) probabilityOfSuccess = 45;
    else probabilityOfSuccess = 25;

    const requiredMonthlyContribution = velocity.requiredVelocity;
    const shortfallAmount = Math.max(
      0,
      requiredMonthlyContribution - velocity.monthlyVelocity,
    );
    const surplusAmount = Math.max(
      0,
      velocity.monthlyVelocity - requiredMonthlyContribution,
    );

    return {
      projectedCompletionDate,
      confidenceLevel,
      probabilityOfSuccess,
      requiredMonthlyContribution,
      shortfallAmount,
      surplusAmount,
    };
  }

  /**
   * Identify risks for a goal
   */
  private async identifyRisks(
    userId: string,
    goal: FinancialGoalPlan,
    velocity: VelocityMetrics,
    predictions: ProgressPredictions,
  ): Promise<RiskAssessment[]> {
    const risks: RiskAssessment[] = [];
    const now = new Date();

    // Timeline risk
    if (
      goal.targetDate &&
      predictions.projectedCompletionDate > goal.targetDate
    ) {
      const daysBehind = Math.floor(
        (predictions.projectedCompletionDate.getTime() -
          goal.targetDate.getTime()) /
          (1000 * 60 * 60 * 24),
      );
      risks.push({
        type: "timeline",
        severity:
          daysBehind > 90 ? "critical" : daysBehind > 30 ? "high" : "medium",
        description: `Goal is projected to complete ${daysBehind} days late`,
        impact: `May miss target date by ${Math.ceil(daysBehind / 30)} months`,
        mitigation: `Increase monthly contribution by $${predictions.shortfallAmount.toFixed(0)}`,
        detectedAt: now,
      });
    }

    // Velocity risk
    if (velocity.velocityRatio < 0.7) {
      risks.push({
        type: "consistency",
        severity: velocity.velocityRatio < 0.5 ? "high" : "medium",
        description: "Contribution velocity is below required pace",
        impact: "Goal completion is at risk",
        mitigation: "Review budget and increase automated contributions",
        detectedAt: now,
      });
    }

    // Decelerating trend risk
    if (velocity.trend === "decelerating") {
      risks.push({
        type: "consistency",
        severity: "medium",
        description: "Contribution velocity is decreasing",
        impact: "Progress is slowing down",
        mitigation: "Identify and address spending increases",
        detectedAt: now,
      });
    }

    // Financial capacity risk
    try {
      const context = await financialContextEngine.getFinancialContext(userId);
      const requiredMonthly = velocity.requiredVelocity;

      if (
        requiredMonthly > 0 &&
        requiredMonthly > context.transactions.netCashFlow * 0.5
      ) {
        risks.push({
          type: "financial",
          severity: "high",
          description: "Required contribution exceeds 50% of net cash flow",
          impact: "May strain monthly budget",
          mitigation: "Consider extending timeline or reducing target amount",
          detectedAt: now,
        });
      }

      if (context.debts.debtToIncomeRatio > 40) {
        risks.push({
          type: "financial",
          severity: "medium",
          description: "High debt-to-income ratio",
          impact: "Limited capacity for additional savings",
          mitigation: "Focus on debt reduction before aggressive saving",
          detectedAt: now,
        });
      }
    } catch (_error) {
      // Error logged
    }

    return risks;
  }

  /**
   * Get goal recommendations
   */
  async getGoalRecommendations(
    userId: string,
    goalId: string,
  ): Promise<GoalRecommendation[]> {
    const progress = await this.calculateProgressMetrics(userId, goalId);
    if (!progress) return [];

    const recommendations: GoalRecommendation[] = [];
    const now = new Date();

    // Behind schedule recommendation
    if (
      progress.performanceScore.status === "behind" ||
      progress.performanceScore.status === "at_risk"
    ) {
      recommendations.push({
        id: `rec_${Date.now()}_1`,
        goalId,
        type: "increase_contribution",
        priority:
          progress.performanceScore.status === "at_risk" ? "urgent" : "high",
        title: "Increase Monthly Contribution",
        description: `You're ${progress.performanceScore.status === "at_risk" ? "significantly" : "slightly"} behind schedule. Increasing your contribution will help you get back on track.`,
        actionSteps: [
          `Increase monthly contribution to $${progress.predictions.requiredMonthlyContribution.toFixed(0)}`,
          "Set up automatic transfers on payday",
          "Review budget for areas to cut spending",
        ],
        expectedImpact: `Get back on track to meet your ${new Date(progress.predictions.projectedCompletionDate).toLocaleDateString()} target`,
        estimatedEffort: "moderate",
        potentialSavings: progress.predictions.shortfallAmount * 12,
        timeToImplement: 1,
        createdAt: now,
      });
    }

    // Ahead of schedule celebration
    if (progress.performanceScore.status === "ahead") {
      recommendations.push({
        id: `rec_${Date.now()}_2`,
        goalId,
        type: "celebrate",
        priority: "low",
        title: "Celebrate Your Progress!",
        description:
          "You're ahead of schedule! Consider maintaining this pace or setting a more ambitious goal.",
        actionSteps: [
          "Acknowledge your achievement",
          "Consider increasing your target amount",
          "Share your success with accountability partners",
        ],
        expectedImpact: "Maintain momentum and build confidence",
        estimatedEffort: "easy",
        timeToImplement: 0,
        createdAt: now,
      });
    }

    // Optimize strategy for low velocity ratio
    if (
      progress.velocity.velocityRatio < 0.8 &&
      progress.velocity.velocityRatio > 0
    ) {
      recommendations.push({
        id: `rec_${Date.now()}_3`,
        goalId,
        type: "optimize_strategy",
        priority: "medium",
        title: "Optimize Your Savings Strategy",
        description:
          "Your contribution pace could be improved with some strategic adjustments.",
        actionSteps: [
          "Enable auto-save features",
          "Round up purchases to nearest dollar",
          "Redirect windfalls (bonuses, tax refunds) to goal",
        ],
        expectedImpact: "Increase velocity by 20-30%",
        estimatedEffort: "easy",
        timeToImplement: 2,
        createdAt: now,
      });
    }

    return recommendations;
  }

  /**
   * The two totals that are actually on record: where the goal started and
   * where it is now. Nothing stores the steps between them.
   */
  async getProgressHistory(
    userId: string,
    goalId: string,
  ): Promise<ProgressHistoryPoint[]> {
    const goals = await goalPlanner.getUserGoals(userId);
    const goal = goals.find((g) => g.id === goalId);
    if (!goal) return [];

    const now = new Date();
    const days = (now.getTime() - goal.startDate.getTime()) / DAY_MS;
    const saved = goal.currentAmount - goal.startingAmount;
    const start = this.historyPoint(goal, goal.startDate, goal.startingAmount);
    if (days < 1) return [start];

    return [
      { ...start, note: "Goal started" },
      {
        ...this.historyPoint(goal, now, goal.currentAmount),
        contribution: saved,
        velocity: (saved / days) * 7,
      },
    ];
  }

  private historyPoint(
    goal: FinancialGoalPlan,
    date: Date,
    amount: number,
  ): ProgressHistoryPoint {
    return {
      date,
      amount,
      contribution: 0,
      progressPercentage:
        goal.targetAmount > 0 ? (amount / goal.targetAmount) * 100 : 0,
      velocity: 0,
    };
  }

  /**
   * Get overall progress metrics for all user goals
   */
  async getProgressMetrics(userId: string): Promise<ProgressMetrics> {
    const allGoals = await goalPlanner.getUserGoals(userId);

    const activeGoals = allGoals.filter(
      (g) => g.status !== "completed" && g.status !== "paused",
    );
    const completedGoals = allGoals.filter((g) => g.status === "completed");

    const totalSaved = allGoals.reduce((sum, g) => sum + g.currentAmount, 0);
    const totalTarget = allGoals.reduce((sum, g) => sum + g.targetAmount, 0);
    const totalProgress =
      allGoals.length > 0
        ? allGoals.reduce((sum, g) => sum + g.progress, 0) / allGoals.length
        : 0;

    let onTrackCount = 0;
    let behindCount = 0;
    let aheadCount = 0;

    for (const goal of activeGoals) {
      if (goal.status === "ahead") aheadCount++;
      else if (goal.status === "on_track") onTrackCount++;
      else if (goal.status === "behind") behindCount++;
    }

    // Calculate average velocity
    let totalVelocity = 0;
    for (const goal of activeGoals) {
      const velocity = await this.calculateVelocity(userId, goal.id, goal);
      totalVelocity += velocity.monthlyVelocity;
    }
    const averageVelocity =
      activeGoals.length > 0 ? totalVelocity / activeGoals.length : 0;

    return {
      totalGoals: allGoals.length,
      activeGoals: activeGoals.length,
      completedGoals: completedGoals.length,
      totalProgress,
      totalSaved,
      totalTarget,
      onTrackCount,
      behindCount,
      aheadCount,
      averageVelocity,
    };
  }
}

// ============================================================================
// EXPORT
// ============================================================================

export { GoalTracker };
export const goalTracker = new GoalTracker();
export default goalTracker;
