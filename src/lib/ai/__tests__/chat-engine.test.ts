/** @jest-environment node */

const mockComplete = jest.fn();
const mockSession = jest.fn();
jest.mock("@/lib/model-router", () => ({
  getModelRouter: () => ({
    complete: (...args: unknown[]) => mockComplete(...args),
    getModel: () => "test-model",
  }),
  TaskType: new Proxy({}, { get: (_target, name) => name }),
}));
jest.mock("../chat-db-service", () => ({
  chatDbService: {
    getSession: () => mockSession(),
    getRecentMessages: async () => [],
    createMessage: async (_session: string, _user: string, message: object) => ({ id: "m", ...message }),
  },
}));

import { FinancialChatEngine } from "../chat-engine";

const snapshot = {
  netWorth: 1000,
  monthlyIncome: 5000,
  monthlyExpenses: 4000,
  cashFlow: 1000,
  totalDebt: 0,
  totalSavings: 200,
  activeGoals: 1,
  budgets: [],
};

async function promptWith(healthScore: number | null): Promise<string> {
  mockComplete.mockResolvedValue({
    choices: [{ message: { content: "Hello" } }],
    model: "test-model",
    usage: { total_tokens: 5 },
  });
  mockSession.mockResolvedValue({
    id: "s",
    status: "active",
    sessionType: "general",
    financialSnapshot: { ...snapshot, healthScore },
    context: {},
  });
  await new FinancialChatEngine().sendMessage("u1", { sessionId: "s", message: "Hi" });
  return JSON.stringify(mockComplete.mock.calls[0]);
}

describe("FinancialChatEngine", () => {
  it("tells the model a health score only when there is one", async () => {
    expect(await promptWith(64)).toContain("Financial Health Score: 64/100");
    mockComplete.mockClear();
    const without = await promptWith(null);
    expect(without).toContain("Net Worth: $1,000");
    expect(without).not.toContain("Financial Health Score");
  });
});
