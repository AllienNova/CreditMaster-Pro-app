/**
 * The money clients against what the web routes really return: shapes, signs,
 * required parameters, and failures that must stay failures.
 */

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
const mockDelete = jest.fn();

jest.mock("../client", () => ({
  api: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPatch(...a),
    delete: (...a: unknown[]) => mockDelete(...a),
  },
}));

import {
  billNegotiationApi,
  budgetApi,
  financialGoalsApi,
  mapWebSubscription,
  mapWebTransaction,
  subscriptionTrackerApi,
  transactionApi,
  vitalityApi,
  withoutAssumedOffers,
} from "../financial";

const ok = (data: unknown, extra = {}) => ({ success: true, data, ...extra });
const failed = { success: false, error: { code: "HTTP_500", message: "no" } };
const ONCE = { offlineSupport: false, retryCount: 0 };

describe("transactionApi.getAll", () => {
  const accounts = ok([{ accountId: "acc-1" }, { accountId: "acc-2" }]);
  const route = (perAccount: Record<string, unknown>) => (path: string) => {
    if (path === "/financial/accounts") return Promise.resolve(accounts);
    const id = new URLSearchParams(path.split("?")[1]).get("accountId") ?? "";
    return Promise.resolve(perAccount[id]);
  };

  it("asks each account for a dated range and merges newest first", async () => {
    mockGet.mockImplementation(
      route({
        "acc-1": ok([{ id: "a", date: "2026-01-01", amount: 10 }]),
        "acc-2": ok([{ id: "b", date: "2026-02-01", amount: -50 }]),
      }),
    );
    const res = await transactionApi.getAll();
    const query = new URLSearchParams(mockGet.mock.calls[1][0].split("?")[1]);
    expect(query.get("accountId")).toBe("acc-1");
    expect(query.get("startDate")).toBeTruthy();
    expect(query.get("endDate")).toBeTruthy();
    expect(res.data?.items.map((t) => [t.id, t.amount, t.type])).toEqual([
      ["b", 50, "income"],
      ["a", -10, "expense"],
    ]);
  });

  it("filters and pages", async () => {
    mockGet.mockResolvedValue(
      ok([
        { id: "a", date: "2026-01-03", amount: 1, category: ["Food"] },
        { id: "b", date: "2026-01-02", amount: 2, category: ["Food"] },
        { id: "c", date: "2026-01-01", amount: 3, category: ["Rent"] },
        { id: "d", date: "2026-01-01", amount: -3, category: ["Food"] },
      ]),
    );
    const res = await transactionApi.getAll({
      accountId: "acc-1",
      category: "Food",
      type: "expense",
      limit: 1,
      page: 1,
    });
    expect(res.data).toMatchObject({ total: 2, hasMore: true });
    expect(res.data?.items[0].id).toBe("a");
  });

  it("fails when one account fails, rather than understate spending", async () => {
    mockGet.mockImplementation(route({ "acc-1": ok([]), "acc-2": failed }));
    expect((await transactionApi.getAll()).success).toBe(false);
  });

  it("fails when the accounts cannot be read", async () => {
    mockGet.mockResolvedValue(failed);
    expect(await transactionApi.getAll()).toEqual({
      success: false,
      error: failed.error,
    });
  });

  it("names a missing category and never returns minus zero", () => {
    const t = mapWebTransaction({ id: "x" });
    expect(t.category).toBe("Uncategorized");
    expect(Object.is(t.amount, 0)).toBe(true);
  });
});

describe("budgetApi", () => {
  const web = {
    id: "b1",
    category: "groceries",
    budgetedAmount: 200,
    spentAmount: 180,
    period: "monthly",
  };

  it("adapts the route's bare array", async () => {
    mockGet.mockResolvedValue(ok([web]));
    const res = await budgetApi.getAll();
    expect(res.data?.budgets[0]).toMatchObject({
      limit: 200,
      spent: 180,
      remaining: 20,
    });
  });

  it("keeps a failed read a failure", async () => {
    mockGet.mockResolvedValue(failed);
    expect((await budgetApi.getAll()).success).toBe(false);
    expect((await budgetApi.getAlerts()).success).toBe(false);
  });

  it("alerts from the budgets, only at 80% or more", async () => {
    mockGet.mockResolvedValue(
      ok([web, { ...web, id: "b2", spentAmount: 20 }, { id: "b3" }]),
    );
    const res = await budgetApi.getAlerts();
    expect(res.data?.alerts).toEqual([
      { category: "groceries", percentUsed: 90, remaining: 20 },
    ]);
  });

  it("creates, updates and deletes under the names the route takes", async () => {
    mockPost.mockResolvedValue(ok(web));
    mockPatch.mockResolvedValue(failed);
    mockDelete.mockResolvedValue(ok({ success: true }));
    const created = await budgetApi.create({
      category: "groceries",
      limit: 200,
      period: "monthly",
    });
    expect(created.data?.id).toBe("b1");
    expect(mockPost.mock.calls[0][1]).toMatchObject({ budgetedAmount: 200 });
    const updated = await budgetApi.update("b1", { limit: 300 });
    expect(updated.success).toBe(false);
    expect(mockPatch.mock.calls[0][0]).toBe("/financial/budgets/b1");
    await budgetApi.delete("b1");
    expect(mockDelete).toHaveBeenCalledWith("/financial/budgets/b1");
  });
});

describe("financialGoalsApi", () => {
  const web = { id: "g1", name: "House", targetAmount: 100, currentAmount: 5 };

  it.each([
    ["home", "home_down_payment"],
    ["other", "custom"],
    ["vacation", "vacation"],
  ] as const)("sends a %s goal as %s with a targetDate", async (type, sent) => {
    mockPost.mockResolvedValue(ok(web));
    await financialGoalsApi.create({
      name: "House",
      type,
      targetAmount: 100,
      deadline: "2027-01-01",
    } as Parameters<typeof financialGoalsApi.create>[0]);
    expect(mockPost).toHaveBeenCalledWith("/financial/goals", {
      name: "House",
      type: sent,
      targetAmount: 100,
      targetDate: "2027-01-01",
    });
  });

  it("records a contribution once: never queued, never retried", async () => {
    mockPost.mockResolvedValue(ok(web));
    const res = await financialGoalsApi.addContribution("g1", 5);
    expect(mockPost).toHaveBeenCalledWith(
      "/financial/goals/g1/contribute",
      { amount: 5 },
      ONCE,
    );
    expect(res.data?.currentAmount).toBe(5);
  });

  it("reads and updates one goal", async () => {
    mockGet.mockResolvedValue(failed);
    mockPatch.mockResolvedValue(ok(web));
    expect((await financialGoalsApi.getById("g1")).success).toBe(false);
    await financialGoalsApi.update("g1", { deadline: "2028-01-01" });
    expect(mockPatch.mock.calls[0][1].targetDate).toBe("2028-01-01");
  });
});

describe("vitalityApi", () => {
  it("keeps an unknown score null", async () => {
    mockGet.mockResolvedValue(ok({ healthScore: null }));
    expect((await vitalityApi.get()).data).toEqual({
      score: null,
      trend: "stable",
      insights: [],
      predictions: [],
    });
  });

  it("treats a degraded answer as a failure, not a score of 0", async () => {
    mockGet.mockResolvedValue(ok({ healthScore: 0 }, { degraded: true }));
    expect((await vitalityApi.get()).success).toBe(false);
  });

  it("drops the server's confidence and impact", async () => {
    mockGet.mockResolvedValue(
      ok({
        healthScore: 70,
        healthTrend: "improving",
        insights: [
          { id: "i", type: "t", title: "T", description: "D", impact: "high" },
        ],
        predictions: [
          { metric: "M", currentValue: 1, trend: "up", confidence: 90 },
        ],
      }),
    );
    const { data } = await vitalityApi.get();
    expect(data?.trend).toBe("improving");
    expect(data?.insights[0]).not.toHaveProperty("impact");
    expect(data?.predictions[0]).not.toHaveProperty("confidence");
  });
});

describe("subscriptionTrackerApi", () => {
  const web = {
    id: "s1",
    name: "Music",
    amount: 10,
    frequency: "monthly",
    category: "entertainment",
    status: "active" as const,
    annualCost: 120,
  };

  it("reads an unset date, sent as 1970, as unknown", () => {
    const at = (nextBillingDate?: string | null) =>
      mapWebSubscription({ ...web, nextBillingDate }).nextBillingDate;
    expect(at("1970-01-01T00:00:00.000Z")).toBeNull();
    expect(at(null)).toBeNull();
    expect(at("2027-01-01T00:00:00.000Z")).toBe("2027-01-01T00:00:00.000Z");
  });

  it("returns rows, and keeps a failure a failure", async () => {
    mockGet.mockResolvedValueOnce(ok({ subscriptions: [web] }));
    expect((await subscriptionTrackerApi.getAll()).data).toHaveLength(1);
    mockGet.mockResolvedValueOnce(ok({}));
    expect((await subscriptionTrackerApi.getAll()).success).toBe(false);
  });
});

describe("billNegotiationApi", () => {
  const negotiation = {
    id: "n1",
    merchantName: "Net",
    currentAmount: 80,
    targetAmount: 60,
    scripts: {
      phoneScript: "Hello\nOther Co offers this for $49 a month.",
      emailScript: "e",
      chatScript: "c",
    },
    comparisonData: { competitors: [{ provider: "Other Co", rate: 49 }] },
  };

  it("blanks prices nobody has quoted", () => {
    expect(
      withoutAssumedOffers("Other Co is $49", [
        { provider: "Other Co", rate: 49 },
      ]),
    ).toBe("[COMPETITOR YOU CHECKED] is [THEIR PRICE]");
    expect(withoutAssumedOffers("plain")).toBe("plain");
  });

  it("keeps the bill and drops the invented savings", async () => {
    mockGet.mockImplementation((path: string) =>
      Promise.resolve(
        path.includes("opportunities")
          ? ok({
              opportunities: [
                {
                  billId: "b",
                  merchantName: "Net",
                  category: "internet",
                  currentAmount: 80,
                  potentialSavings: 30,
                  confidence: 0.9,
                },
              ],
            })
          : ok({ negotiations: [negotiation] }),
      ),
    );
    const { data } = await billNegotiationApi.getOverview();
    expect(data?.bills[0]).toEqual({
      billId: "b",
      merchantName: "Net",
      category: "internet",
      currentAmount: 80,
    });
    expect(data?.active[0].scripts?.phone).not.toMatch(/49|Other Co/);
    expect(data?.active[0].attempts).toBe(0);
  });

  it("fails when either list fails", async () => {
    mockGet.mockResolvedValue(failed);
    expect((await billNegotiationApi.getOverview()).success).toBe(false);
  });

  it("prepares and records once, never queued", async () => {
    mockPost.mockResolvedValue(ok({ negotiation }));
    const made = await billNegotiationApi.prepare("b", 60);
    expect(made.data?.id).toBe("n1");
    expect(mockPost.mock.calls[0]).toEqual([
      "/financial/bills/negotiate",
      { billId: "b", negotiationType: "rate_reduction", targetAmount: 60 },
      ONCE,
    ]);
    mockPost.mockResolvedValue(failed);
    const recorded = await billNegotiationApi.recordAttempt("n1", {
      method: "phone",
      outcome: "rejected",
    });
    expect(recorded.success).toBe(false);
  });
});
