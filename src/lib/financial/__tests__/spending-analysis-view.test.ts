import {
  toSpendingView,
  spendingAnalysisResponseSchema,
  type MonthlyFlow,
} from "@/lib/financial/spending-analysis-view";

/**
 * The regression these cover: the screen read `data.byCategory` and
 * `data.byMonth`, neither of which GET /api/financial/spending returns, and
 * crashed on `.slice()` of undefined for every user.
 */

const serverResponse = () => ({
  totalSpending: 1250.5,
  averageDaily: 41.68,
  topCategories: [
    { category: "Groceries", amount: 600, percentage: 48, transactionCount: 12 },
    { category: "Transport", amount: 400, percentage: 32, transactionCount: 8 },
    { category: "Dining", amount: 250.5, percentage: 20, transactionCount: 5 },
  ],
  topMerchants: [
    { merchant: "Whole Foods", amount: 320, transactionCount: 6 },
    { merchant: "Shell", amount: 180, transactionCount: 4 },
  ],
  comparisonToPreviousMonth: -12.5,
  insights: ["Your top spending category is Groceries at $600.00"],
});

const months: MonthlyFlow[] = [
  { month: "2026-07", monthLabel: "Jul", income: 5000, expenses: 3800 },
  { month: "2026-08", monthLabel: "Aug", income: 5000, expenses: 4200 },
];

describe("toSpendingView", () => {
  it("maps the server's topCategories onto the byCategory the screen renders", () => {
    const view = toSpendingView(serverResponse());
    expect(view.byCategory).toHaveLength(3);
    expect(view.byCategory[0]).toEqual({
      category: "Groceries",
      amount: 600,
      percentage: 48,
      transactionCount: 12,
    });
  });

  it("renames merchant to name, which the screen reads", () => {
    const view = toSpendingView(serverResponse());
    expect(view.topMerchants[0]).toEqual({
      name: "Whole Foods",
      amount: 320,
      transactionCount: 6,
    });
    // The pre-fix screen read `.name` off the server's `merchant` key and
    // rendered an empty merchant label.
    expect(view.topMerchants.every((m) => typeof m.name === "string" && m.name)).toBe(true);
  });

  it("derives transactionCount by summing every category, not the top slice", () => {
    expect(toSpendingView(serverResponse()).transactionCount).toBe(25);
  });

  it("derives averageTransaction from total over count", () => {
    const view = toSpendingView(serverResponse());
    expect(view.averageTransaction).toBeCloseTo(1250.5 / 25, 10);
  });

  it("returns 0 for averageTransaction rather than dividing by zero", () => {
    const view = toSpendingView({
      ...serverResponse(),
      topCategories: [],
      totalSpending: 0,
    });
    expect(view.transactionCount).toBe(0);
    expect(view.averageTransaction).toBe(0);
    expect(Number.isFinite(view.averageTransaction)).toBe(true);
  });

  it("gives byMonth an empty array when cash flow has not loaded", () => {
    const view = toSpendingView(serverResponse());
    // The crash was `.map`/`.slice` on undefined. Empty is renderable.
    expect(view.byMonth).toEqual([]);
    expect(() => view.byMonth.map((m) => m.amount)).not.toThrow();
  });

  it("builds byMonth from the cash-flow months the screen already fetches", () => {
    const view = toSpendingView(serverResponse(), months);
    expect(view.byMonth).toEqual([
      { month: "Jul", amount: 3800 },
      { month: "Aug", amount: 4200 },
    ]);
  });

  it("falls back to the raw month key when no label is supplied", () => {
    const view = toSpendingView(serverResponse(), [
      { month: "2026-09", income: 1, expenses: 2 },
    ]);
    expect(view.byMonth[0].month).toBe("2026-09");
  });

  it("derives income and cash flow only when months are present", () => {
    expect(toSpendingView(serverResponse()).income).toBeUndefined();
    expect(toSpendingView(serverResponse()).cashFlow).toBeUndefined();

    const view = toSpendingView(serverResponse(), months);
    expect(view.income).toBe(10000);
    expect(view.cashFlow).toBe(10000 - 8000);
  });

  it("defaults absent arrays so an empty account renders instead of throwing", () => {
    const view = toSpendingView({ totalSpending: 0, averageDaily: 0 });
    expect(view.byCategory).toEqual([]);
    expect(view.topMerchants).toEqual([]);
    expect(view.insights).toEqual([]);
    expect(view.comparisonToPreviousMonth).toBe(0);
    expect(() => view.byCategory.slice(0, 8)).not.toThrow();
  });

  it("throws when a required scalar is missing, so a broken endpoint shows the error state", () => {
    // A response without totalSpending is a broken endpoint, not an empty
    // account, and must not be rendered as $0.
    expect(() => toSpendingView({ averageDaily: 10 })).toThrow();
  });

  it("rejects a wrong-typed scalar rather than coercing it", () => {
    expect(() =>
      toSpendingView({ totalSpending: "1250.50", averageDaily: 41.68 }),
    ).toThrow();
  });

  it("rejects a malformed category row", () => {
    expect(() =>
      toSpendingView({
        totalSpending: 1,
        averageDaily: 1,
        topCategories: [{ category: "Groceries", amount: 600 }],
      }),
    ).toThrow();
  });

  it("rejects a negative transaction count", () => {
    expect(() =>
      spendingAnalysisResponseSchema.parse({
        totalSpending: 1,
        averageDaily: 1,
        topMerchants: [{ merchant: "X", amount: 1, transactionCount: -1 }],
      }),
    ).toThrow();
  });
});
