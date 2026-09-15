import {
  incomeHistoryWindow,
  summarizeIncomeHistory,
  type IncomeHistoryTransaction,
} from "@/lib/financial/income-history";

const now = new Date("2026-09-08T12:00:00Z");
function transaction(
  overrides: Partial<IncomeHistoryTransaction> = {},
): IncomeHistoryTransaction {
  return {
    date: "2026-08-15",
    amount: -100.1,
    name: "Payroll deposit",
    merchant_name: "Employer",
    category: ["Transfer", "Payroll"],
    is_pending: false,
    ...overrides,
  };
}

describe("income history", () => {
  it("uses complete UTC calendar months across year boundaries", () => {
    expect(incomeHistoryWindow("3", now)).toEqual({
      startDate: "2026-06-01",
      endDateExclusive: "2026-09-01",
    });
    expect(incomeHistoryWindow("12", new Date("2024-03-01T00:00:00Z"))).toEqual(
      {
        startDate: "2023-03-01",
        endDateExclusive: "2024-03-01",
      },
    );
  });

  it("adds exact cents and includes zero-income months in the average", () => {
    const result = summarizeIncomeHistory(
      [transaction(), transaction({ amount: -0.2, date: "2026-07-10" })],
      "6",
      now,
    );
    expect(result.totalCents).toBe(10030);
    expect(result.averageMonthlyCents).toBe(1672);
    expect(result.projectedAnnualCents).toBe(20060);
    expect(result.months).toEqual([
      { month: "2026-03", totalCents: 0 },
      { month: "2026-04", totalCents: 0 },
      { month: "2026-05", totalCents: 0 },
      { month: "2026-06", totalCents: 0 },
      { month: "2026-07", totalCents: 20 },
      { month: "2026-08", totalCents: 10010 },
    ]);
    expect(result.sources).toEqual([
      {
        name: "Employer",
        totalCents: 10030,
        paymentCount: 2,
        lastReceived: "2026-08-15",
      },
    ]);
  });

  it("excludes transfers, refunds, pending deposits, expenses and dates outside the window", () => {
    const excluded = [
      transaction({ category: ["Transfer", "Credit"] }),
      transaction({ category: ["Shops", "Refund"] }),
      transaction({ category: null }),
      transaction({ is_pending: true }),
      transaction({ is_pending: null }),
      transaction({ amount: 100 }),
      transaction({ amount: 0 }),
      transaction({ date: "2026-09-01" }),
      transaction({ date: "2026-05-31" }),
    ];
    expect(summarizeIncomeHistory(excluded, "3", now)).toMatchObject({
      totalCents: 0,
      averageMonthlyCents: 0,
      projectedAnnualCents: 0,
      sources: [],
      months: [
        { month: "2026-06", totalCents: 0 },
        { month: "2026-07", totalCents: 0 },
        { month: "2026-08", totalCents: 0 },
      ],
    });
  });

  it("recognizes explicit income categories and uses source-name fallbacks", () => {
    const result = summarizeIncomeHistory(
      [
        transaction({
          category: [" INCOME_WAGES "],
          merchant_name: "  ",
          name: "Salary",
          amount: -30,
        }),
        transaction({
          category: ["Income", "Dividends"],
          merchant_name: null,
          name: null,
          amount: -10,
        }),
        transaction({
          category: ["Interest Income"],
          merchant_name: "Bank",
          amount: -20,
        }),
      ],
      "3",
      now,
    );
    expect(
      result.sources.map(({ name, totalCents }) => ({ name, totalCents })),
    ).toEqual([
      { name: "Salary", totalCents: 3000 },
      { name: "Bank", totalCents: 2000 },
      { name: "Unspecified income source", totalCents: 1000 },
    ]);
  });

  it.each([-0.001, -100.123, -Infinity, NaN, -Number.MAX_SAFE_INTEGER])(
    "rejects invalid or imprecise income amount %s",
    (amount) => {
      expect(() =>
        summarizeIncomeHistory([transaction({ amount })], "3", now),
      ).toThrow();
    },
  );

  it("rejects totals that exceed safe integer precision", () => {
    const deposit = transaction({ amount: -50000000000000 });
    expect(() =>
      summarizeIncomeHistory([deposit, deposit], "12", now),
    ).toThrow();
  });
});
