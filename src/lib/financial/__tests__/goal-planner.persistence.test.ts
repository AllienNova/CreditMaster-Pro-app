/** What a goal looks like in `financial_goals`, going in and coming back. */

const mockInsert = jest.fn();
const mockRows = jest.fn();
const mockUpdate = jest.fn();
const mockSingle = jest.fn();
const mockComplete = jest.fn();

jest.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleClient: () => ({
    from: () => ({
      insert: (row: unknown) => mockInsert(row),
      select: () => ({
        eq: () => ({
          order: () => mockRows(),
          eq: () => ({ single: () => mockSingle() }),
        }),
      }),
      update: (row: unknown) => {
        mockUpdate(row);
        return { eq: () => ({ eq: async () => ({ error: null }) }) };
      },
    }),
  }),
}));
jest.mock("../financial-context-engine", () => ({
  financialContextEngine: {
    getFinancialContext: async () => ({
      accounts: { totalSavings: 0 },
      transactions: { totalIncome: 5000, totalExpenses: 4000, netCashFlow: 1000 },
      debts: { debtToIncomeRatio: 10 },
    }),
  },
}));
jest.mock("@/lib/model-router", () => ({
  getModelRouter: () => ({ complete: (...args: unknown[]) => mockComplete(...args) }),
  TaskType: { FINANCIAL_ADVICE: "financial_advice" },
}));

import { goalPlanner } from "../goal-planner";
import {
  goalPriorityFromRow,
  goalPriorityToNumber,
  goalTypeColumns,
  goalTypeFromRow,
  GOAL_TYPES,
} from "../goal-columns";

// The CHECK constraints on the table.
const TABLE_TYPES = [
  "emergency_fund", "debt_payoff", "savings", "investment",
  "retirement", "home_purchase", "education", "custom",
];
const TABLE_CATEGORIES = [
  "emergency_fund", "vacation", "major_purchase", "education",
  "retirement", "home_down_payment", "debt_payoff", "custom",
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const YEAR = 365 * 24 * 60 * 60 * 1000;

const request = {
  userId: "u1",
  type: "vacation" as const,
  name: "Lisbon",
  targetAmount: 4000,
  targetDate: new Date(Date.now() + YEAR),
};

function row(over: Record<string, unknown> = {}) {
  return {
    id: "g1",
    user_id: "u1",
    type: "savings",
    category: null,
    name: "Fund",
    target_amount: 1000,
    current_amount: 100,
    start_date: new Date(Date.now() - YEAR / 2).toISOString(),
    target_date: new Date(Date.now() + YEAR / 2).toISOString(),
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    status: "active",
    priority: 2,
    milestones: [],
    metadata: null,
    ...over,
  };
}

beforeEach(() => mockInsert.mockResolvedValue({ error: null }));

describe("creating a goal", () => {
  it("writes only values the table accepts", async () => {
    await goalPlanner.createGoalPlan({ ...request, currentAmount: 1000, withAdvice: false });
    const saved = mockInsert.mock.calls[0][0];
    expect(saved.id).toMatch(UUID);
    expect(saved).toMatchObject({
      type: "custom",
      category: "vacation",
      status: "active",
      current_amount: 1000,
      metadata: { monthly_contribution: 0, starting_amount: 1000 },
    });
    expect(saved).not.toHaveProperty("monthly_contribution");
    expect(saved.milestones.map((m: { isAchieved: boolean }) => m.isAchieved)).toEqual([
      true, false, false, false,
    ]);
    expect(mockComplete).not.toHaveBeenCalled();
  });

  it("fails when the goal was not saved", async () => {
    mockInsert.mockResolvedValue({ error: { message: "rejected" } });
    await expect(
      goalPlanner.createGoalPlan({ ...request, withAdvice: false }),
    ).rejects.toThrow("Could not save the goal");
  });

  it("offers no tips rather than stock ones when the assistant is down", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    mockComplete.mockRejectedValue(new Error("down"));
    const goal = await goalPlanner.createGoalPlan(request);
    expect(goal.aiRecommendations).toEqual([]);
  });
});

describe("reading goals", () => {
  it("reports pace, the stated contribution and the starting amount", async () => {
    mockRows.mockResolvedValue({
      data: [
        row({ metadata: { monthly_contribution: 50, starting_amount: 20 } }),
        row({ id: "g2", current_amount: 900 }),
        row({ id: "g3", status: "cancelled" }),
        row({ id: "g4", status: "paused" }),
      ],
      error: null,
    });
    const goals = await goalPlanner.getUserGoals("u1");
    expect(goals.map((g) => [g.id, g.status])).toEqual([
      ["g1", "behind"],
      ["g2", "ahead"],
      ["g4", "paused"],
    ]);
    expect(goals[0]).toMatchObject({ monthlyContribution: 50, startingAmount: 20 });
    expect(goals[1]).toMatchObject({ monthlyContribution: 0, startingAmount: 0 });
  });

  it("never calls a goal without a date late", async () => {
    mockRows.mockResolvedValue({ data: [row({ target_date: null })], error: null });
    const [goal] = await goalPlanner.getUserGoals("u1");
    expect(goal).toMatchObject({
      targetDate: null,
      projectedCompletionDate: undefined,
      status: "on_track",
      suggestedContribution: 0,
    });
    expect(await goalPlanner.getAdjustmentSuggestions("u1", "g1")).toEqual([]);
  });

  it("does not turn a failed read into an empty list", async () => {
    mockRows.mockResolvedValue({ data: null, error: { message: "down" } });
    await expect(goalPlanner.getUserGoals("u1")).rejects.toThrow("Could not load goals");
  });

  it("reopens a finished goal whose total is corrected downwards", async () => {
    mockSingle.mockResolvedValue({
      data: row({ status: "completed", current_amount: 1000 }),
      error: null,
    });
    await goalPlanner.updateGoalProgress("u1", "g1", 400);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ status: "active", current_amount: 400 }),
    );
  });
});

describe("goal columns", () => {
  it.each(GOAL_TYPES)("stores and restores %s", (type) => {
    const columns = goalTypeColumns(type);
    expect(TABLE_TYPES).toContain(columns.type);
    if (columns.category) expect(TABLE_CATEGORIES).toContain(columns.category);
    expect(goalTypeFromRow(columns)).toBe(type);
  });

  it("reads types and priorities other writers left behind", () => {
    expect(goalTypeFromRow({ type: "home_purchase" })).toBe("home_down_payment");
    expect(goalTypeFromRow({ type: "savings", category: "vacation" })).toBe("vacation");
    expect(goalTypeFromRow({ type: "nonsense" })).toBe("custom");
    expect(goalPriorityFromRow(goalPriorityToNumber("urgent"))).toBe("urgent");
    expect(goalPriorityFromRow(null)).toBeNull();
    expect(goalPriorityFromRow(9)).toBeNull();
  });
});
