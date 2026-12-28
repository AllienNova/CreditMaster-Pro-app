/**
 * Health Score Calculator Tests
 *
 * Tests for the HealthScoreCalculator class.
 */

import {
  healthScoreCalculator,
  HealthScoreCalculator,
} from "../health-score-calculator";
import type {
  AggregatedAccounts,
  CategorizedTransactions,
  BudgetStatus,
  FinancialGoal,
  DebtAnalysis,
  CreditSummary,
} from "../types/financial-context.types";

// Helper to create properly typed mock input
const createMockAccounts = (): AggregatedAccounts => ({
  checking: [
    {
      id: "acc-1",
      institutionName: "Test Bank",
      accountName: "Checking",
      accountType: "checking",
      currentBalance: 5000,
      isLinked: true,
      lastUpdatedAt: new Date(),
    },
  ],
  savings: [
    {
      id: "acc-2",
      institutionName: "Test Bank",
      accountName: "Savings",
      accountType: "savings",
      currentBalance: 10000,
      isLinked: true,
      lastUpdatedAt: new Date(),
    },
  ],
  credit: [
    {
      id: "acc-3",
      institutionName: "Test Bank",
      accountName: "Credit Card",
      accountType: "credit",
      currentBalance: 2000,
      creditLimit: 10000,
      isLinked: true,
      lastUpdatedAt: new Date(),
    },
  ],
  investment: [],
  loan: [],
  totalAssets: 15000,
  totalLiabilities: 2000,
  totalSavings: 10000,
  netWorth: 13000,
  lastSyncedAt: new Date(),
});

const createMockTransactions = (): CategorizedTransactions => ({
  recentTransactions: [],
  byCategory: [],
  byMerchant: [],
  totalIncome: 5000,
  totalExpenses: 3000,
  netCashFlow: 2000,
  period: {
    startDate: new Date(),
    endDate: new Date(),
    daysIncluded: 30,
  },
});

const createMockDebts = (): DebtAnalysis => ({
  totalDebt: 2000,
  monthlyPayments: 200,
  debtToIncomeRatio: 0.04,
  averageInterestRate: 15.0,
  debts: [],
  payoffStrategies: [],
  projectedPayoffDate: new Date(),
  totalInterestSaved: 0,
});

const createMockCreditProfile = (): CreditSummary => ({
  currentScore: 720,
  scoreChange: 10,
  scoreChangeDirection: "up",
  lastUpdated: new Date(),
  scoreHistory: [],
  factors: [],
  activeDisputes: 0,
  resolvedDisputes: 0,
  bureauScores: [],
});

interface HealthScoreInput {
  accounts: AggregatedAccounts;
  transactions: CategorizedTransactions;
  budgets: BudgetStatus[];
  goals: FinancialGoal[];
  debts: DebtAnalysis;
  creditProfile: CreditSummary;
}

const createMockInput = (): HealthScoreInput => ({
  accounts: createMockAccounts(),
  transactions: createMockTransactions(),
  budgets: [],
  goals: [],
  debts: createMockDebts(),
  creditProfile: createMockCreditProfile(),
});

/** A member who has linked nothing yet. */
const emptyInput = (): HealthScoreInput => {
  const input = createMockInput();
  Object.assign(input.accounts, { checking: [], savings: [], credit: [] });
  Object.assign(input.transactions, { totalIncome: 0, totalExpenses: 0 });
  Object.assign(input.debts, { totalDebt: 0, monthlyPayments: 0 });
  input.creditProfile.currentScore = 0;
  return input;
};

describe("HealthScoreCalculator", () => {
  describe("exports", () => {
    it("should export HealthScoreCalculator class", () => {
      expect(HealthScoreCalculator).toBeDefined();
      expect(typeof HealthScoreCalculator).toBe("function");
    });

    it("should export healthScoreCalculator singleton", () => {
      expect(healthScoreCalculator).toBeDefined();
      expect(healthScoreCalculator).toBeInstanceOf(HealthScoreCalculator);
    });
  });

  describe("class methods", () => {
    it("should have calculateScore method", () => {
      expect(typeof healthScoreCalculator.calculateScore).toBe("function");
    });
  });

  describe("calculateScore", () => {
    it("should calculate a valid health score", async () => {
      const input = createMockInput();
      const score = await healthScoreCalculator.calculateScore(input);

      expect(score).toBeDefined();
      expect(score.overallScore).toBeGreaterThanOrEqual(0);
      expect(score.overallScore).toBeLessThanOrEqual(100);
    });

    it("should score all four components when everything is known", async () => {
      const input = createMockInput();
      const score = await healthScoreCalculator.calculateScore(input);

      // Savings 50 + 15 (3.3 months) + 25 (40% rate); debt 4% of income;
      // spending 70 + 10 (60% of income); credit 75 - 5 (20% utilization).
      expect(score.breakdown.savings?.score).toBe(90);
      expect(score.breakdown.debt?.score).toBe(100);
      expect(score.breakdown.spending?.score).toBe(80);
      expect(score.breakdown.credit?.score).toBe(70);
      expect(score.breakdown).not.toHaveProperty("insurance");
      // (90*.25 + 100*.25 + 80*.2 + 70*.2) / .9
      expect(score.overallScore).toBe(86);
      expect(score.grade).toBe("B");
    });

    it("should assign correct grade based on score", async () => {
      const input = createMockInput();
      const score = await healthScoreCalculator.calculateScore(input);

      const validGrades = ["A", "B", "C", "D", "F"];
      expect(validGrades).toContain(score.grade);
    });

    it("should have calculatedAt timestamp", async () => {
      const input = createMockInput();
      const score = await healthScoreCalculator.calculateScore(input);

      expect(score.calculatedAt).toBeInstanceOf(Date);
    });

    it("should return appropriate grade for high credit score", async () => {
      const input = createMockInput();
      input.creditProfile.currentScore = 800;
      input.accounts.savings = [
        {
          id: "acc-high",
          institutionName: "Test Bank",
          accountName: "High Savings",
          accountType: "savings",
          currentBalance: 50000,
          isLinked: true,
          lastUpdatedAt: new Date(),
        },
      ];
      input.debts.totalDebt = 0;
      input.debts.debtToIncomeRatio = 0;

      const score = await healthScoreCalculator.calculateScore(input);

      // High values should trend toward A or B grade
      expect(["A", "B", "C"]).toContain(score.grade);
    });

    it("gives no score and no grade when nothing is known", async () => {
      const score = await healthScoreCalculator.calculateScore(emptyInput());

      expect(score.overallScore).toBeNull();
      expect(score.grade).toBeNull();
      expect(score.breakdown).toEqual({
        savings: null,
        debt: null,
        spending: null,
        credit: null,
      });
    });

    it("scores only the part that is known", async () => {
      const input = emptyInput();
      input.creditProfile.currentScore = 750;

      const score = await healthScoreCalculator.calculateScore(input);

      expect(score.overallScore).toBe(90);
      expect(score.breakdown.savings).toBeNull();
    });

    it("does not call someone debt free when no credit or loan is linked", async () => {
      const input = createMockInput();
      input.debts.totalDebt = 0;
      input.accounts.credit = [];

      const score = await healthScoreCalculator.calculateScore(input);

      expect(score.breakdown.debt).toBeNull();
    });

    it("scores a zero balance on a linked credit account", async () => {
      const input = createMockInput();
      input.debts.totalDebt = 0;

      const score = await healthScoreCalculator.calculateScore(input);

      expect(score.breakdown.debt?.score).toBe(100);
    });

    it("does not judge debt when income is unknown", async () => {
      const input = createMockInput();
      input.transactions.totalIncome = 0;

      const score = await healthScoreCalculator.calculateScore(input);

      expect(score.breakdown.debt).toBeNull();
    });

    it.each([
      [1000, 100],
      [1800, 80],
      [2100, 60],
      [2500, 40],
    ])(
      "works out debt payments of $%i against income itself",
      async (monthlyPayments, expected) => {
        // The context engine always reports a ratio of 0.
        const input = createMockInput();
        input.debts.debtToIncomeRatio = 0;
        input.debts.monthlyPayments = monthlyPayments;

        const score = await healthScoreCalculator.calculateScore(input);

        expect(score.breakdown.debt?.score).toBe(expected);
      },
    );

    it("does not count spending with no income as a perfect savings rate", async () => {
      const input = createMockInput();
      input.transactions.totalExpenses = 0;

      const score = await healthScoreCalculator.calculateScore(input);

      expect(score.breakdown.savings).toBeNull();
      expect(score.breakdown.spending).toBeNull();
    });

    it.each([
      [30000, 100],
      [9000, 90],
      [3000, 80],
      [1000, 65],
    ])("scores $%i of savings against expenses", async (balance, expected) => {
      const input = createMockInput();
      input.accounts.savings[0].currentBalance = balance;

      const score = await healthScoreCalculator.calculateScore(input);

      expect(score.breakdown.savings?.score).toBe(expected);
    });

    it.each([
      [4200, 70, 70],
      [4400, 60, 70],
      [4700, 45, 50],
    ])(
      "scores $%i of spending from $5,000 of income",
      async (totalExpenses, savings, spending) => {
        const input = createMockInput();
        input.transactions.totalExpenses = totalExpenses;

        const score = await healthScoreCalculator.calculateScore(input);

        expect(score.breakdown.savings?.score).toBe(savings);
        expect(score.breakdown.spending?.score).toBe(spending);
      },
    );

    it.each([
      [100, "on_track", 100],
      [110, "over_budget", 85],
      [120, "over_budget", 75],
      [150, "over_budget", 60],
    ] as const)(
      "scores $%i spent against a $100 budget",
      async (spentAmount, status, expected) => {
        const input = createMockInput();
        input.budgets = [
          { budgetedAmount: 100, spentAmount, status } as BudgetStatus,
        ];

        const score = await healthScoreCalculator.calculateScore(input);

        expect(score.breakdown.spending?.score).toBe(expected);
      },
    );

    it.each([
      [810, 95],
      [750, 85],
      [600, 50],
      [500, 25],
    ])("scores a credit score of %i", async (currentScore, expected) => {
      const input = createMockInput();
      input.creditProfile.currentScore = currentScore;

      const score = await healthScoreCalculator.calculateScore(input);

      expect(score.breakdown.credit?.score).toBe(expected);
    });

    it.each([
      [500, 75],
      [4000, 60],
      [9000, 50],
    ])("scores $%i used of a $10,000 limit", async (balance, expected) => {
      const input = createMockInput();
      input.accounts.credit[0].currentBalance = balance;

      const score = await healthScoreCalculator.calculateScore(input);

      expect(score.breakdown.credit?.score).toBe(expected);
    });

    it("ignores utilization when no limit is known", async () => {
      const input = createMockInput();
      input.accounts.credit[0].creditLimit = undefined;

      const score = await healthScoreCalculator.calculateScore(input);

      expect(score.breakdown.credit?.factors).toEqual(["Credit score 720"]);
    });

    it("counts high interest debt and active goals", async () => {
      const input = createMockInput();
      input.debts.debts = [
        { interestRate: 24 } as DebtAnalysis["debts"][number],
      ];
      input.goals = [{ status: "active" } as FinancialGoal];

      const score = await healthScoreCalculator.calculateScore(input);

      expect(score.breakdown.debt?.score).toBe(90);
      expect(score.breakdown.savings?.score).toBe(100);
    });
  });
});
