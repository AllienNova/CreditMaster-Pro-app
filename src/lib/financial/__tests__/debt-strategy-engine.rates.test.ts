/** What the debt engine says when a lender's rate is, and is not, on record. */

const mockGetContext = jest.fn();
const mockComplete = jest.fn();

jest.mock("../financial-context-engine", () => ({
  financialContextEngine: {
    getFinancialContext: (...args: unknown[]) => mockGetContext(...args),
  },
}));
jest.mock("@/lib/model-router", () => ({
  getModelRouter: () => ({ complete: (...args: unknown[]) => mockComplete(...args) }),
  TaskType: { FINANCIAL_ADVICE: "financial_advice" },
}));

import { debtStrategyEngine } from "../debt-strategy-engine";

const debt = (id: string, balance: number, interestRate: number | null) => ({
  id,
  name: id,
  type: "credit_card",
  balance,
  interestRate,
  minimumPayment: 100,
});

function withDebts(debts: ReturnType<typeof debt>[], averageInterestRate: number | null) {
  mockGetContext.mockResolvedValue({
    accounts: { totalSavings: 5000 },
    transactions: { totalIncome: 6000 },
    creditProfile: { currentScore: 760 },
    debts: {
      debts,
      totalDebt: debts.reduce((sum, d) => sum + d.balance, 0),
      monthlyPayments: 100 * debts.length,
      debtToIncomeRatio: 10,
      averageInterestRate,
    },
  });
}

beforeEach(() => mockComplete.mockResolvedValue({ choices: [] }));

describe("debt strategy engine and interest rates", () => {
  it("offers no payoff plan while a rate is missing, and says which is needed", async () => {
    withDebts([debt("a", 1000, 24), debt("b", 2000, null)], 24);
    const result = await debtStrategyEngine.analyzeDebtStrategy({ userId: "u1" });
    expect(result.strategies).toEqual([]);
    expect(result.recommendedStrategy).toBe("none");
    expect(result.recommendationReason).toContain("1 of your 2 debts");
  });

  it("does not call a debt with no recorded rate high interest", async () => {
    withDebts([debt("b", 2000, null)], null);
    const result = await debtStrategyEngine.analyzeDebtStrategy({ userId: "u1" });
    expect(result.averageInterestRate).toBeNull();
    expect(result.refinancingOpportunities).toEqual([]);
    expect(result.warningFlags).toEqual([]);
    expect(JSON.stringify(mockComplete.mock.calls[0])).toContain("interest rates not recorded");
  });

  it("compares plans, and refinances in the same units as the debt, when rates are known", async () => {
    withDebts([debt("small", 1000, 12), debt("dear", 3000, 24)], 18);
    const result = await debtStrategyEngine.analyzeDebtStrategy({ userId: "u1" });
    expect(result.strategies.map((s) => s.strategy)).toEqual(["avalanche", "snowball", "hybrid"]);
    // 760 is the top tier: 8%. $3,000 at 16 points less is $40 a month.
    const dear = result.refinancingOpportunities.find((o) => o.debtId === "dear");
    expect(dear).toMatchObject({ currentRate: 24, potentialRate: 8 });
    expect(dear?.monthlySavings).toBeCloseTo(40, 2);
  });
});
