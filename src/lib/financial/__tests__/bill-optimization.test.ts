/**
 * Tests for bill analysis.
 *
 * The route this supports told every user to quote "competitor pricing from
 * Spectrum ($59.99/mo)" at an 85% success probability, and to cancel a
 * streaming service on a usage score no telemetry produces. These tests pin
 * the arithmetic that replaced it, and pin the places where a figure is
 * genuinely unknown — so "never negotiated" cannot render as "failed every
 * time", and an unreadable bill cannot be summed as free.
 */

import {
  amountIncreases,
  analyseBills,
  dueDateClusters,
  monthlyAmountOf,
  normaliseBillFrequency,
  summariseNegotiations,
  type RecurringBillInput,
} from "../bill-optimization";

const bill = (over: Partial<RecurringBillInput> = {}): RecurringBillInput => ({
  id: "bill-1",
  name: "Internet Service",
  category: "utilities",
  amount: 89.99,
  frequency: "monthly",
  dueDay: 5,
  lastPaidAmount: 89.99,
  averageAmount: 89.99,
  isVariable: false,
  provider: "Example ISP",
  status: "active",
  ...over,
});

describe("normaliseBillFrequency", () => {
  it("accepts every frequency the column's CHECK constraint allows", () => {
    for (const f of ["weekly", "biweekly", "monthly", "quarterly", "annually"]) {
      expect(normaliseBillFrequency(f)).toBe(f);
    }
  });

  it("is case- and whitespace-insensitive", () => {
    expect(normaliseBillFrequency("  MONTHLY ")).toBe("monthly");
  });

  it("returns null for anything else", () => {
    for (const raw of ["daily", "fortnightly", "", "  ", null, undefined]) {
      expect(normaliseBillFrequency(raw)).toBeNull();
    }
  });
});

describe("monthlyAmountOf", () => {
  it.each([
    ["monthly", 89.99, 89.99],
    ["weekly", 25, 108.7],
    ["biweekly", 50, 108.7],
    ["quarterly", 300, 100],
    ["annually", 1200, 100],
  ])("normalises a %s bill", (frequency, amount, expected) => {
    expect(monthlyAmountOf(bill({ frequency, amount }))).toBe(expected);
  });

  it("is null — not zero — when the frequency cannot be read", () => {
    // Zero would let the bill vanish into a total as though it were free.
    expect(monthlyAmountOf(bill({ frequency: "whenever" }))).toBeNull();
    expect(monthlyAmountOf(bill({ frequency: null }))).toBeNull();
  });

  it("is null for an unusable amount", () => {
    expect(monthlyAmountOf(bill({ amount: NaN }))).toBeNull();
  });
});

describe("dueDateClusters", () => {
  const monthly = (bills: RecurringBillInput[]) => analyseBills(bills).bills;

  it("reports only days carrying more than one bill", () => {
    const clusters = dueDateClusters(
      monthly([
        bill({ id: "a", name: "Internet", dueDay: 1, amount: 90 }),
        bill({ id: "b", name: "Rent", dueDay: 1, amount: 1400 }),
        bill({ id: "c", name: "Phone", dueDay: 18, amount: 75 }),
      ]),
    );
    expect(clusters).toHaveLength(1);
    expect(clusters[0]).toMatchObject({
      dayOfMonth: 1,
      billCount: 2,
      monthlyAmount: 1490,
    });
    expect(clusters[0].billNames).toEqual(["Internet", "Rent"]);
  });

  it("orders the heaviest day first", () => {
    const clusters = dueDateClusters(
      monthly([
        bill({ id: "a", dueDay: 3, amount: 20 }),
        bill({ id: "b", dueDay: 3, amount: 30 }),
        bill({ id: "c", dueDay: 20, amount: 400 }),
        bill({ id: "d", dueDay: 20, amount: 500 }),
      ]),
    );
    expect(clusters.map((c) => c.dayOfMonth)).toEqual([20, 3]);
  });

  it("excludes a bill whose frequency cannot be read", () => {
    // Otherwise a day reports "3 bills, $0" — a concentration claim its own
    // total contradicts.
    const clusters = dueDateClusters(
      monthly([
        bill({ id: "a", name: "Internet", dueDay: 9, amount: 90 }),
        bill({ id: "b", name: "Rent", dueDay: 9, frequency: "whenever" }),
      ]),
    );
    expect(clusters).toEqual([]);
  });

  it("ignores bills with no recorded due day", () => {
    expect(
      dueDateClusters(
        monthly([
          bill({ id: "a", dueDay: null }),
          bill({ id: "b", dueDay: null }),
        ]),
      ),
    ).toEqual([]);
  });
});

describe("amountIncreases", () => {
  it("reports a bill charged more than its own average", () => {
    const [increase] = amountIncreases([
      bill({ averageAmount: 100, lastPaidAmount: 130 }),
    ]);
    expect(increase).toMatchObject({
      averageAmount: 100,
      lastPaidAmount: 130,
      increase: 30,
      increasePercent: 30,
    });
  });

  it("ignores ordinary variation below the threshold", () => {
    // A metered bill moves every month; a 2% tick is not a finding.
    expect(
      amountIncreases([bill({ averageAmount: 100, lastPaidAmount: 102 })]),
    ).toEqual([]);
  });

  it("ignores an increase too small to matter in absolute terms", () => {
    // 10% of $4 is 40 cents.
    expect(
      amountIncreases([bill({ averageAmount: 4, lastPaidAmount: 4.4 })]),
    ).toEqual([]);
  });

  it("does not report a bill that got cheaper", () => {
    expect(
      amountIncreases([bill({ averageAmount: 100, lastPaidAmount: 80 })]),
    ).toEqual([]);
  });

  it("skips bills with no average or no last payment to compare", () => {
    expect(
      amountIncreases([
        bill({ averageAmount: null, lastPaidAmount: 130 }),
        bill({ id: "b", averageAmount: 100, lastPaidAmount: null }),
        bill({ id: "c", averageAmount: 0, lastPaidAmount: 130 }),
      ]),
    ).toEqual([]);
  });

  it("orders the biggest increase first", () => {
    const found = amountIncreases([
      bill({ id: "small", averageAmount: 100, lastPaidAmount: 120 }),
      bill({ id: "big", averageAmount: 200, lastPaidAmount: 300 }),
    ]);
    expect(found.map((f) => f.id)).toEqual(["big", "small"]);
  });

  it("breaks an equal-increase tie by name, so the order is stable", () => {
    const names = (bills: RecurringBillInput[]) =>
      amountIncreases(bills).map((f) => f.name);
    const a = bill({ id: "a", name: "Water", averageAmount: 100, lastPaidAmount: 120 });
    const b = bill({ id: "b", name: "Gas", averageAmount: 200, lastPaidAmount: 220 });
    // Same +$20 either way round; the result must not depend on input order.
    expect(names([a, b])).toEqual(["Gas", "Water"]);
    expect(names([b, a])).toEqual(["Gas", "Water"]);
  });
});

describe("summariseNegotiations", () => {
  it("is null when nothing has ever been attempted", () => {
    // 0% would read as "you tried and failed every time".
    expect(summariseNegotiations([])).toBeNull();
  });

  it("counts the user's own attempts and successes", () => {
    const record = summariseNegotiations([
      { success: true, savingsAchieved: 20 },
      { success: false },
      { success: true, savingsAchieved: 15 },
      { success: false },
    ]);
    expect(record).toEqual({
      attempts: 4,
      successes: 2,
      successRate: 50,
      totalMonthlySaved: 35,
    });
  });

  it("derives a saving from the recorded rates when it was not stored", () => {
    const record = summariseNegotiations([
      { success: true, previousMonthlyRate: 90, newMonthlyRate: 70 },
    ]);
    expect(record?.totalMonthlySaved).toBe(20);
  });

  it("never counts a negative saving from a rate that went up", () => {
    const record = summariseNegotiations([
      { success: true, previousMonthlyRate: 70, newMonthlyRate: 90 },
    ]);
    expect(record?.totalMonthlySaved).toBe(0);
  });

  it("clamps a stored negative saving the same way as a rate delta", () => {
    // The two shapes describe the same thing. If only one clamps, an outcome
    // recorded as -20 subtracts from the total while the equivalent pair of
    // rates cannot.
    const stored = summariseNegotiations([
      { success: true, savingsAchieved: -20 },
    ]);
    const rates = summariseNegotiations([
      { success: true, previousMonthlyRate: 70, newMonthlyRate: 90 },
    ]);
    expect(stored?.totalMonthlySaved).toBe(0);
    expect(stored?.totalMonthlySaved).toBe(rates?.totalMonthlySaved);
  });

  it("reports a genuine 0% when every attempt failed", () => {
    const record = summariseNegotiations([{ success: false }, { success: false }]);
    expect(record).toMatchObject({ attempts: 2, successes: 0, successRate: 0 });
  });
});

describe("analyseBills", () => {
  it("totals the bills at their monthly cost", () => {
    const result = analyseBills([
      bill({ id: "a", amount: 90, frequency: "monthly" }),
      bill({ id: "b", amount: 1200, frequency: "annually" }),
    ]);
    expect(result.monthlyTotal).toBe(190);
  });

  it("excludes a bill whose frequency cannot be read, and says so", () => {
    const result = analyseBills([
      bill({ id: "a", amount: 90, frequency: "monthly" }),
      bill({ id: "b", amount: 500, frequency: "every other tuesday" }),
    ]);
    expect(result.monthlyTotal).toBe(90);
    expect(result.unreadableFrequencyCount).toBe(1);
    expect(result.bills.find((b) => b.id === "b")?.monthlyAmount).toBeNull();
  });

  it("drops a bill whose amount is unusable rather than emitting NaN", () => {
    // `BillMonthly.amount` is typed `number`; a NaN there serialises as JSON
    // `null` and a consumer doing arithmetic on it gets silent nonsense.
    const result = analyseBills([
      bill({ id: "ok", amount: 90 }),
      bill({ id: "bad", amount: NaN }),
    ]);
    expect(result.bills.map((b) => b.id)).toEqual(["ok"]);
    expect(result.unusableAmountCount).toBe(1);
    for (const b of result.bills) {
      expect(Number.isFinite(b.amount)).toBe(true);
    }
  });

  it("drops cancelled and paused bills", () => {
    const result = analyseBills([
      bill({ id: "a" }),
      bill({ id: "b", status: "cancelled" }),
      bill({ id: "c", status: "paused" }),
    ]);
    expect(result.bills.map((b) => b.id)).toEqual(["a"]);
  });

  it("treats a missing status as active", () => {
    expect(analyseBills([bill({ status: null })]).bills).toHaveLength(1);
  });

  it("groups by category, heaviest first", () => {
    const result = analyseBills([
      bill({ id: "a", category: "utilities", amount: 90 }),
      bill({ id: "b", category: "insurance", amount: 165 }),
      bill({ id: "c", category: "utilities", amount: 75 }),
    ]);
    expect(result.byCategory).toEqual([
      { category: "utilities", monthlyAmount: 165, billCount: 2 },
      { category: "insurance", monthlyAmount: 165, billCount: 1 },
    ]);
  });

  it("labels a bill with no category rather than dropping it", () => {
    const result = analyseBills([bill({ category: null })]);
    expect(result.byCategory[0].category).toBe("uncategorised");
  });

  it("lists variable bills separately", () => {
    const result = analyseBills([
      bill({ id: "fixed", isVariable: false }),
      bill({ id: "metered", isVariable: true }),
    ]);
    expect(result.variableBills.map((b) => b.id)).toEqual(["metered"]);
  });

  it("returns an empty, non-committal analysis for no bills", () => {
    const result = analyseBills([]);
    expect(result.monthlyTotal).toBe(0);
    expect(result.bills).toEqual([]);
    expect(result.byCategory).toEqual([]);
    expect(result.dueDateClusters).toEqual([]);
    expect(result.negotiation).toBeNull();
  });

  it("never exposes an estimated saving, probability or usage score", () => {
    // The removed fabrications. If any reappears, this fails.
    const result = analyseBills([bill()]) as unknown as Record<string, unknown>;
    expect(result.estimatedSavings).toBeUndefined();
    expect(result.successProbability).toBeUndefined();
    expect(result.usageScore).toBeUndefined();
    expect(result.negotiationOpportunities).toBeUndefined();
    expect(result.subscriptionOptimizations).toBeUndefined();

    const first = result.bills as Record<string, unknown>[];
    expect(first[0].estimatedSavings).toBeUndefined();
    expect(first[0].successProbability).toBeUndefined();
    expect(first[0].tips).toBeUndefined();
    expect(first[0].recommendation).toBeUndefined();
  });
});
