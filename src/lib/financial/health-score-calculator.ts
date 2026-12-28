/**
 * Financial health score (0-100) from savings, debt, spending and credit.
 *
 * Only what can be measured is scored. A component is null when the person has
 * no data for it, and the overall score is the weighted average of the
 * components that remain, or null when there are none. Insurance is not scored:
 * the app holds no insurance data.
 *
 * Grades: 90 A, 80 B, 70 C, 60 D, below that F.
 */

import {
  FinancialHealthScore,
  HealthScoreBreakdown,
  ComponentScore,
  AggregatedAccounts,
  CategorizedTransactions,
  BudgetStatus,
  FinancialGoal,
  DebtAnalysis,
  CreditSummary,
} from "./types/financial-context.types";

const SCORE_WEIGHTS = {
  savings: 0.25,
  debt: 0.25,
  spending: 0.2,
  credit: 0.2,
} as const;

const THRESHOLDS = {
  emergencyFundMonths: { excellent: 6, good: 3, fair: 1 },
  savingsRate: { excellent: 20, good: 15, fair: 10 },
  debtToIncome: { excellent: 20, good: 36, fair: 43 },
  creditUtilization: { excellent: 10, good: 30, fair: 50 },
  budgetAdherence: { excellent: 95, good: 85, fair: 70 },
};

const HIGH_INTEREST_RATE = 15;

export interface HealthScoreInput {
  accounts: AggregatedAccounts;
  transactions: CategorizedTransactions;
  budgets: BudgetStatus[];
  goals: FinancialGoal[];
  debts: DebtAnalysis;
  creditProfile: CreditSummary;
}

/** One measured input: how far it moves the component, and why. */
interface Adjustment {
  points: number;
  factor: string;
}

function toComponent(
  base: number,
  weight: number,
  adjustments: Adjustment[],
): ComponentScore {
  const total = adjustments.reduce((sum, a) => sum + a.points, base);
  const score = Math.max(0, Math.min(100, total));
  return {
    score,
    weight,
    status: getStatus(score),
    factors: adjustments.map((a) => a.factor),
  };
}

function getStatus(score: number): ComponentScore["status"] {
  if (score >= 90) return "excellent";
  if (score >= 75) return "good";
  if (score >= 60) return "fair";
  if (score >= 40) return "poor";
  return "critical";
}

function getGrade(score: number): "A" | "B" | "C" | "D" | "F" {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

function scoreEmergencyFund(input: HealthScoreInput): Adjustment | null {
  const { savings } = input.accounts;
  const { totalExpenses } = input.transactions;
  if (savings.length === 0 || totalExpenses <= 0) return null;

  const balance = savings.reduce((sum, a) => sum + a.currentBalance, 0);
  const months = balance / totalExpenses;
  const limits = THRESHOLDS.emergencyFundMonths;

  if (months >= limits.excellent)
    return { points: 25, factor: "Emergency fund covers 6 months or more" };
  if (months >= limits.good)
    return { points: 15, factor: "Emergency fund covers 3 to 6 months" };
  if (months >= limits.fair)
    return { points: 5, factor: "Emergency fund covers 1 to 3 months" };
  return { points: -10, factor: "Emergency fund covers less than 1 month" };
}

function scoreSavingsRate(input: HealthScoreInput): Adjustment | null {
  const { totalIncome, totalExpenses } = input.transactions;
  if (totalIncome <= 0 || totalExpenses <= 0) return null;

  const rate = ((totalIncome - totalExpenses) / totalIncome) * 100;
  const factor = `Savings rate ${rate.toFixed(1)}%`;
  const limits = THRESHOLDS.savingsRate;

  if (rate >= limits.excellent) return { points: 25, factor };
  if (rate >= limits.good) return { points: 15, factor };
  if (rate >= limits.fair) return { points: 5, factor };
  return { points: -10, factor };
}

function calculateSavings(input: HealthScoreInput): ComponentScore | null {
  const measured = [scoreEmergencyFund(input), scoreSavingsRate(input)].filter(
    (a): a is Adjustment => a !== null,
  );
  if (measured.length === 0) return null;

  const active = input.goals.filter((g) => g.status === "active").length;
  if (active > 0) {
    measured.push({ points: 10, factor: `${active} active savings goal(s)` });
  }
  return toComponent(50, SCORE_WEIGHTS.savings, measured);
}

function scoreDebtToIncome(ratio: number): Adjustment {
  const factor = `Debt payments are ${ratio.toFixed(1)}% of income`;
  const limits = THRESHOLDS.debtToIncome;
  if (ratio <= limits.excellent) return { points: 0, factor };
  if (ratio <= limits.good) return { points: -20, factor };
  if (ratio <= limits.fair) return { points: -40, factor };
  return { points: -60, factor };
}

function calculateDebt(input: HealthScoreInput): ComponentScore | null {
  const { totalDebt, monthlyPayments, debts } = input.debts;
  const { totalIncome } = input.transactions;
  const { credit, loan } = input.accounts;

  if (totalDebt <= 0) {
    // Zero is only a fact when an account that could carry debt is linked.
    if (credit.length + loan.length === 0) return null;
    return toComponent(100, SCORE_WEIGHTS.debt, [
      { points: 0, factor: "No balance on linked credit or loan accounts" },
    ]);
  }

  // Without income and payments there is nothing to judge the debt against.
  if (totalIncome <= 0 || monthlyPayments <= 0) return null;

  const adjustments = [scoreDebtToIncome((monthlyPayments / totalIncome) * 100)];
  const highInterest = debts.filter(
    (d) => d.interestRate !== null && d.interestRate > HIGH_INTEREST_RATE,
  ).length;
  if (highInterest > 0) {
    adjustments.push({
      points: -10,
      factor: `${highInterest} debt(s) above ${HIGH_INTEREST_RATE}% interest`,
    });
  }
  return toComponent(100, SCORE_WEIGHTS.debt, adjustments);
}

function scoreBudgets(budgets: BudgetStatus[]): Adjustment[] {
  const active = budgets.filter((b) => b.budgetedAmount > 0);
  if (active.length === 0) return [];

  const adherence =
    active.reduce(
      (sum, b) =>
        sum +
        Math.min(
          100,
          (1 - (b.spentAmount - b.budgetedAmount) / b.budgetedAmount) * 100,
        ),
      0,
    ) / active.length;
  const factor = `Budget adherence ${adherence.toFixed(0)}%`;
  const limits = THRESHOLDS.budgetAdherence;

  const adjustments: Adjustment[] = [];
  if (adherence >= limits.excellent) adjustments.push({ points: 20, factor });
  else if (adherence >= limits.good) adjustments.push({ points: 10, factor });
  else if (adherence >= limits.fair) adjustments.push({ points: 0, factor });
  else adjustments.push({ points: -15, factor });

  const over = budgets.filter((b) => b.status === "over_budget").length;
  if (over > 0) {
    adjustments.push({
      points: -5 * over,
      factor: `${over} category(ies) over budget`,
    });
  }
  return adjustments;
}

function scoreSpendingRatio(input: HealthScoreInput): Adjustment | null {
  const { totalIncome, totalExpenses } = input.transactions;
  if (totalIncome <= 0 || totalExpenses <= 0) return null;

  const ratio = (totalExpenses / totalIncome) * 100;
  const factor = `Spending is ${ratio.toFixed(0)}% of income`;
  if (ratio <= 70) return { points: 10, factor };
  if (ratio <= 90) return { points: 0, factor };
  return { points: -20, factor };
}

function calculateSpending(input: HealthScoreInput): ComponentScore | null {
  const ratio = scoreSpendingRatio(input);
  const measured = [...scoreBudgets(input.budgets), ...(ratio ? [ratio] : [])];
  if (measured.length === 0) return null;
  return toComponent(70, SCORE_WEIGHTS.spending, measured);
}

function baseFromCreditScore(creditScore: number): number {
  if (creditScore >= 800) return 100;
  if (creditScore >= 740) return 90;
  if (creditScore >= 670) return 75;
  if (creditScore >= 580) return 55;
  return 30;
}

function scoreUtilization(accounts: AggregatedAccounts): Adjustment | null {
  // Only accounts whose limit is known: a balance with no limit is not usage.
  const withLimit = accounts.credit.filter((a) => (a.creditLimit ?? 0) > 0);
  if (withLimit.length === 0) return null;

  const limit = withLimit.reduce((sum, a) => sum + (a.creditLimit ?? 0), 0);
  const used = withLimit.reduce(
    (sum, a) => sum + Math.abs(a.currentBalance),
    0,
  );
  const utilization = (used / limit) * 100;
  const factor = `Credit utilization ${utilization.toFixed(0)}%`;
  const limits = THRESHOLDS.creditUtilization;

  if (utilization <= limits.excellent) return { points: 0, factor };
  if (utilization <= limits.good) return { points: -5, factor };
  if (utilization <= limits.fair) return { points: -15, factor };
  return { points: -25, factor };
}

function calculateCredit(input: HealthScoreInput): ComponentScore | null {
  const { currentScore } = input.creditProfile;
  if (currentScore <= 0) return null;

  const utilization = scoreUtilization(input.accounts);
  return toComponent(baseFromCreditScore(currentScore), SCORE_WEIGHTS.credit, [
    { points: 0, factor: `Credit score ${currentScore}` },
    ...(utilization ? [utilization] : []),
  ]);
}

export class HealthScoreCalculator {
  async calculateScore(input: HealthScoreInput): Promise<FinancialHealthScore> {
    const breakdown: HealthScoreBreakdown = {
      savings: calculateSavings(input),
      debt: calculateDebt(input),
      spending: calculateSpending(input),
      credit: calculateCredit(input),
    };

    const measured = Object.values(breakdown).filter(
      (c): c is ComponentScore => c !== null,
    );
    const totalWeight = measured.reduce((sum, c) => sum + c.weight, 0);
    const overallScore =
      totalWeight > 0
        ? Math.round(
            measured.reduce((sum, c) => sum + c.score * c.weight, 0) /
              totalWeight,
          )
        : null;

    return {
      overallScore,
      grade: overallScore === null ? null : getGrade(overallScore),
      breakdown,
      calculatedAt: new Date(),
    };
  }
}

export const healthScoreCalculator = new HealthScoreCalculator();
export default healthScoreCalculator;
