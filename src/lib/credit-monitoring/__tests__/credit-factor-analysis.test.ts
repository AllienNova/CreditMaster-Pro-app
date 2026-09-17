/**
 * Tests for credit factor analysis.
 *
 * The route this supports used to state "currently at 42% utilization" and
 * "100% on-time for 24 months" to every user, from no data. These tests pin
 * the arithmetic that replaced those claims, and — just as importantly — pin
 * the cases where a factor cannot be measured, so "unknown" can never quietly
 * become "fine".
 */

import {
  analyseCreditFactors,
  computeOnTime,
  computeUtilization,
  isLatePeriod,
  toPeriods,
  type CreditAccountInput,
} from "../credit-factor-analysis";

const NOW = new Date("2026-09-16T00:00:00.000Z");

const card = (over: Partial<CreditAccountInput> = {}): CreditAccountInput => ({
  accountType: "credit_card",
  balance: 2000,
  creditLimit: 10000,
  paymentStatus: "current",
  paymentHistory: ["C", "C", "C", "C"],
  openedDate: "2018-01-01",
  closedDate: null,
  ...over,
});

describe("toPeriods", () => {
  it("reads an array of codes", () => {
    expect(toPeriods(["C", "30", "C"])).toEqual(["C", "30", "C"]);
  });

  it("reads a concatenated string into codes", () => {
    expect(toPeriods("CC30C")).toEqual(["C", "C", "30", "C"]);
  });

  it("returns nothing for an absent or unusable value", () => {
    for (const raw of [null, undefined, "", "   ", [] as string[]]) {
      expect(toPeriods(raw)).toEqual([]);
    }
  });
});

describe("isLatePeriod", () => {
  it.each(["30", "60", "90", "120", "150", "180"])("treats %s as late", (code) => {
    expect(isLatePeriod(code)).toBe(true);
  });

  it("treats a current period as not late", () => {
    expect(isLatePeriod("C")).toBe(false);
  });
});

describe("computeUtilization", () => {
  it("is balance over limit across revolving accounts", () => {
    expect(
      computeUtilization([
        card({ balance: 2000, creditLimit: 5000 }),
        card({ balance: 2200, creditLimit: 5000 }),
      ]),
    ).toBe(42);
  });

  it("ignores accounts that are not revolving", () => {
    // A mortgage balance against a card limit would be a meaningless ratio.
    expect(
      computeUtilization([
        card({ balance: 3000, creditLimit: 10000 }),
        card({ accountType: "mortgage", balance: 250000, creditLimit: null }),
      ]),
    ).toBe(30);
  });

  it("is null — not zero — when no limit is known", () => {
    // Reporting 0% would read as perfect utilisation on unknown data.
    expect(computeUtilization([card({ creditLimit: null })])).toBeNull();
    expect(computeUtilization([])).toBeNull();
  });
});

describe("computeOnTime", () => {
  it("is the share of reported periods that were not late", () => {
    expect(computeOnTime([card({ paymentHistory: ["C", "C", "30", "C"] })])).toBe(75);
  });

  it("counts periods across every account", () => {
    expect(
      computeOnTime([
        card({ paymentHistory: ["C", "C"] }),
        card({ paymentHistory: ["30", "60"] }),
      ]),
    ).toBe(50);
  });

  it("is null when nothing is reported", () => {
    expect(computeOnTime([card({ paymentHistory: null })])).toBeNull();
  });
});

describe("analyseCreditFactors", () => {
  it("uses FICO's published category weights", () => {
    const { factors } = analyseCreditFactors([card()], NOW);
    expect(factors.map((f) => [f.factor, f.weight])).toEqual([
      ["Payment history", 35],
      ["Amounts owed", 30],
      ["Length of credit history", 15],
      ["Credit mix", 10],
      ["New credit", 10],
    ]);
  });

  it("describes what was measured, with the measurement attached", () => {
    const { factors } = analyseCreditFactors(
      [card({ balance: 4200, creditLimit: 10000, paymentHistory: ["C", "C", "30", "C"] })],
      NOW,
    );
    const owed = factors.find((f) => f.factor === "Amounts owed")!;
    expect(owed.description).toBe("Revolving utilisation is 42% of the total limit.");
    expect(owed.measured).toBe(42);
    expect(owed.unit).toBe("percent");
    expect(owed.currentImpact).toBe("negative");
  });

  it("says a factor is unmeasurable rather than scoring it as good", () => {
    const { factors } = analyseCreditFactors([card({ creditLimit: null })], NOW);
    const owed = factors.find((f) => f.factor === "Amounts owed")!;
    expect(owed.measured).toBeNull();
    expect(owed.description).toMatch(/cannot be measured/i);
    expect(owed.currentImpact).toBe("neutral");
  });

  it("rates low utilisation and a clean record positively", () => {
    const result = analyseCreditFactors(
      [
        card({ balance: 500, creditLimit: 10000, openedDate: "2010-01-01" }),
        card({ accountType: "auto_loan", creditLimit: null, openedDate: "2015-01-01" }),
        card({ accountType: "mortgage", creditLimit: null, openedDate: "2012-01-01" }),
      ],
      NOW,
    );
    expect(result.utilizationPercent).toBe(5);
    expect(result.onTimePercent).toBe(100);
    expect(result.healthScore).toBeGreaterThan(80);
  });

  it("rates a late, maxed-out file poorly", () => {
    const result = analyseCreditFactors(
      [card({ balance: 9500, creditLimit: 10000, paymentHistory: ["30", "60", "90"], openedDate: "2025-06-01" })],
      NOW,
    );
    expect(result.utilizationPercent).toBe(95);
    expect(result.onTimePercent).toBe(0);
    expect(result.healthScore).toBeLessThan(40);
  });

  it("orders recommended actions by the weight of the factor behind them", () => {
    const result = analyseCreditFactors(
      [card({ balance: 9000, creditLimit: 10000, paymentHistory: ["30", "C"] })],
      NOW,
    );
    // Payment history is 35% and must come before amounts owed at 30%.
    expect(result.recommendedActions[0]).toMatch(/current/i);
    expect(result.recommendedActions[1]).toMatch(/Utilisation/i);
  });

  it("measures account age from the real open date", () => {
    const result = analyseCreditFactors([card({ openedDate: "2016-09-16" })], NOW);
    expect(result.oldestAccountYears).toBeCloseTo(10, 0);
  });

  it("returns an empty, non-committal analysis for no accounts", () => {
    const result = analyseCreditFactors([], NOW);
    expect(result.accountsAnalyzed).toBe(0);
    expect(result.utilizationPercent).toBeNull();
    expect(result.onTimePercent).toBeNull();
    expect(result.oldestAccountYears).toBeNull();
  });

  it("never exposes a score prediction", () => {
    // The removed fabrication. If a field like this reappears, this fails.
    const result = analyseCreditFactors([card()], NOW) as unknown as Record<
      string,
      unknown
    >;
    expect(result.predictions).toBeUndefined();
    expect(result.predictedScore).toBeUndefined();
  });
});
