/**
 * AI Financial Coach - Dashboard API
 *
 * GET /api/ai/financial-coach/dashboard - Get coach dashboard summary
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { financialContextEngine } from "@/lib/financial/financial-context-engine";
import { recommendationEngine } from "@/lib/financial/recommendation-engine";
import { goalPlanner } from "@/lib/financial/goal-planner";
import {
  CoachDashboard,
  Recommendation,
} from "@/lib/financial/types/ai-coach.types";
import type { FinancialContext } from "@/lib/financial/types/financial-context.types";

export const GET = withAuth(
  async (_request: NextRequest, user: AuthedUser) => {
  try {
    // Fetch all data in parallel
    const [context, recommendations, goals] = await Promise.all([
      financialContextEngine.getFinancialContext(user.id),
      recommendationEngine.generateRecommendations({
        userId: user.id,
        limit: 5,
        includeAI: false,
      }),
      goalPlanner.getUserGoals(user.id),
    ]);

    // Calculate dashboard metrics
    const activeGoals = goals.filter(
      (g) => g.status !== "completed" && g.status !== "paused",
    );
    const goalsOnTrack = activeGoals.filter(
      (g) => g.status === "on_track" || g.status === "ahead",
    ).length;

    // Find next milestone
    let nextMilestone:
      | {
          goalName: string;
          id: string;
          name: string;
          targetAmount: number;
          targetPercentage: number;
          achievedDate?: Date;
          isAchieved: boolean;
          celebrationMessage?: string;
        }
      | undefined = undefined;
    for (const goal of activeGoals) {
      const upcoming = goal.milestones.find((m) => !m.isAchieved);
      if (
        upcoming &&
        (!nextMilestone || upcoming.targetAmount < nextMilestone.targetAmount)
      ) {
        nextMilestone = { ...upcoming, goalName: goal.name };
      }
    }

    // Determine budget health
    const overBudgetCount = context.budgets.filter(
      (b) => b.status === "over_budget",
    ).length;
    const budgetHealth =
      context.budgets.length === 0
        ? null
        : overBudgetCount >= 3
        ? "critical"
        : overBudgetCount >= 1
          ? "warning"
          : "healthy";

    // Generate coach message
    const coachMessage = generateCoachMessage(
      context,
      recommendations.recommendations.length,
      activeGoals.length,
    );
    const focusArea = determineFocusArea(
      context,
      recommendations.recommendations,
    );

    const dashboard: CoachDashboard = {
      userId: user.id,
      generatedAt: new Date(),
      healthScore: context.healthScore.overallScore,
      topRecommendations: recommendations.recommendations,
      pendingActionsCount: recommendations.recommendations.filter(
        (r) => r.status === "pending",
      ).length,
      activeGoals: activeGoals.length,
      goalsOnTrack,
      nextMilestone,
      budgetHealth,
      monthlyUnallocated: context.transactions.netCashFlow,
      potentialSavings: recommendations.recommendations.reduce(
        (sum, r) => sum + (r.potentialSavings || 0),
        0,
      ),
      coachMessage,
      focusArea,
      snapshot: {
        healthScore: context.healthScore.overallScore,
        healthGrade: context.healthScore.grade,
        netWorth: context.accounts.netWorth,
        totalDebt: context.debts.totalDebt,
        monthlyIncome: context.transactions.totalIncome,
        monthlyExpenses: context.transactions.totalExpenses,
        savingsRate:
          context.transactions.totalIncome > 0
            ? (context.transactions.netCashFlow /
                context.transactions.totalIncome) *
              100
            : 0,
        emergencyFundMonths:
          context.transactions.totalExpenses > 0
            ? context.accounts.totalSavings / context.transactions.totalExpenses
            : 0,
      },
    };

    return NextResponse.json(dashboard);
  } catch (error) {
    console.error("Error fetching coach dashboard:", error);
    return NextResponse.json(
      { error: "Failed to fetch coach dashboard" },
      { status: 500 },
    );
  }
},
);

function generateCoachMessage(
  context: FinancialContext,
  recCount: number,
  goalCount: number,
): string {
  const score = context.healthScore.overallScore;
  if (score === null) {
    return "There isn't enough data to review yet. Link an account to get started.";
  }
  if (score >= 80) {
    return "The areas we can measure look strong.";
  }
  if (context.debts.debtToIncomeRatio > 40) {
    return "Let's work on reducing your debt. I have some strategies that could help you become debt-free faster.";
  }
  if (recCount > 3) {
    return `I have ${recCount} recommendations to help improve your financial health. Let's tackle them together!`;
  }
  if (goalCount === 0) {
    return "Setting financial goals is the first step to success. Let's create your first goal today!";
  }
  return "Review your recommendations and goals below.";
}

function determineFocusArea(context: FinancialContext, recommendations: Recommendation[]): string {
  if (context.debts.debtToIncomeRatio > 40) return "debt_payoff";
  if (context.accounts.totalSavings < context.transactions.totalExpenses * 3)
    return "emergency_fund";
  if (recommendations.length > 0) return recommendations[0].type;
  return "general";
}
