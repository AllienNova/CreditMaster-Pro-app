/** The advice only quotes money it can work out from the user's own figures. */

const mockContext = jest.fn();
jest.mock("../financial-context-engine", () => ({
  financialContextEngine: { getFinancialContext: () => mockContext() },
}));

const mockComplete = jest.fn();
jest.mock("@/lib/model-router", () => ({
  getModelRouter: () => ({
    complete: (...args: unknown[]) => mockComplete(...args),
    getModel: () => "test-model",
  }),
  TaskType: { FINANCIAL_ADVICE: "financial_advice" },
}));

import { recommendationEngine } from "../recommendation-engine";
import type { RecommendationType } from "../types/ai-coach.types";

const base = {
  accounts: { savings: [], totalSavings: 0, netWorth: 0 },
  transactions: { totalIncome: 0, totalExpenses: 0, netCashFlow: 0 },
  debts: { debts: [], totalDebt: 0, debtToIncomeRatio: 0 },
  investments: { totalValue: 0 },
  creditProfile: { currentScore: 0, factors: [] },
  healthScore: { overallScore: null },
  budgets: [],
};

async function advise(type: RecommendationType, over: object) {
  mockContext.mockResolvedValue({ ...base, ...over });
  const { recommendations } = await recommendationEngine.generateRecommendations({
    userId: "u1",
    types: [type],
    includeAI: false,
  });
  return recommendations[0];
}

describe("recommendation amounts", () => {
  it("leads with the highest known rate and states its yearly cost", async () => {
    const rec = await advise("debt_payoff", {
      debts: {
        debts: [
          { balance: 9000, interestRate: null },
          { balance: 1000, interestRate: 12 },
          { balance: 2000, interestRate: 24 },
        ],
        totalDebt: 12000,
        debtToIncomeRatio: 10,
      },
    });
    expect(rec.rationale).toContain("24% APR costs about $480 a year");
    expect(rec.potentialSavings).toBeUndefined();
  });

  it("says nothing about rates nobody has recorded", async () => {
    const rec = await advise("debt_payoff", {
      debts: { debts: [{ balance: 9000, interestRate: null }], totalDebt: 9000, debtToIncomeRatio: 10 },
    });
    expect(rec).toBeUndefined();
  });

  it("gives no savings or credit advice without an income or a score", async () => {
    expect(await advise("savings_strategy", {})).toBeUndefined();
    expect(await advise("credit_improvement", {})).toBeUndefined();
  });

  it("promises no return, tax saving or bank interest", async () => {
    const wealthy = {
      accounts: { savings: [{ currentBalance: 90000 }], totalSavings: 90000, netWorth: 90000 },
      transactions: { totalIncome: 20000, totalExpenses: 5000, netCashFlow: 15000 },
      creditProfile: { currentScore: 640, factors: [] },
    };
    for (const type of [
      "investment_suggestion",
      "tax_optimization",
      "account_optimization",
      "credit_improvement",
    ] as const) {
      const rec = await advise(type, wealthy);
      expect(rec).toBeDefined();
      expect(rec.potentialSavings).toBeUndefined();
      expect(rec.potentialReturn).toBeUndefined();
    }
  });

  describe("written insights", () => {
    const enrich = async (content: string, over: object = {}) => {
      mockComplete.mockImplementation(async (_task, messages) => {
        const id = /ID: ([^,]+),/.exec(messages[1].content)?.[1];
        return { choices: [{ message: { content: content.replace("ID", id ?? "") } }] };
      });
      mockContext.mockResolvedValue({
        ...base,
        transactions: { totalIncome: 5000, totalExpenses: 4900, netCashFlow: 100 },
        ...over,
      });
      const { recommendations } = await recommendationEngine.generateRecommendations({
        userId: "u1",
        types: ["savings_strategy"],
      });
      return recommendations[0];
    };
    const sent = () => mockComplete.mock.calls[0][1][1].content as string;

    it("says a score is unknown rather than sending a zero", async () => {
      const rec = await enrich('[{"id":"ID","insight":"Start small."}]');
      expect(rec.aiInsight).toBe("Start small.");
      expect(sent()).toContain("Credit Score: not known");
      expect(sent()).toContain("Health Score: not measured");
    });

    it("sends the scores it has", async () => {
      await enrich("[]", {
        creditProfile: { currentScore: 702, factors: [] },
        healthScore: { overallScore: 0 },
      });
      expect(sent()).toContain("Credit Score: 702");
      expect(sent()).toContain("Health Score: 0");
    });

    it("keeps the advice when the answer cannot be used", async () => {
      const rec = await enrich("[not json]");
      expect(rec).toBeDefined();
      expect(rec.aiInsight).toBeUndefined();
    });
  });

  it("suggests comparing savings accounts only below the rate worth comparing", async () => {
    const saving = (interestRate?: number) => ({
      accounts: {
        savings: [{ currentBalance: 9000, interestRate }],
        totalSavings: 9000,
        netWorth: 9000,
      },
    });
    expect(await advise("account_optimization", saving(0.5))).toBeDefined();
    expect(await advise("account_optimization", saving(4.5))).toBeUndefined();
  });
});
