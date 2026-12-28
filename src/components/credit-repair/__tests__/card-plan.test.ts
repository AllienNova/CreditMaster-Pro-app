import {
  amountToTarget,
  nextStatementDate,
  overallPercent,
  payByDate,
  percentUsed,
  planPayments,
} from "../card-plan";

const a = { name: "A", balance: 900, limit: 1000 };
const b = { name: "B", balance: 500, limit: 1000 };

describe("percentUsed", () => {
  it("is balance over limit, and 0 with no limit", () => {
    expect(percentUsed(250, 1000)).toBe(25);
    expect(percentUsed(250, 0)).toBe(0);
    expect(overallPercent([a, b])).toBe(70);
  });
});

describe("amountToTarget", () => {
  it("is never negative", () => {
    expect(amountToTarget(a)).toBe(800);
    expect(amountToTarget({ name: "C", balance: 50, limit: 1000 })).toBe(0);
  });
});

describe("planPayments", () => {
  it("pays the most-used card first and stops when the cash runs out", () => {
    const plan = planPayments([b, a], 900);
    expect(plan.payments.map((p) => [p.name, p.payment])).toEqual([
      ["A", 800],
      ["B", 100],
    ]);
    expect(plan.before).toBe(70);
    expect(plan.after).toBe(25);
    expect(plan.unspent).toBe(0);
  });

  it("clears balances with what is left after every card reaches the target", () => {
    const plan = planPayments([a, b], 1250);
    expect(plan.payments.map((p) => p.payment)).toEqual([850, 400]);
    expect(plan.unspent).toBe(0);
  });

  it("never spends more than is owed", () => {
    const plan = planPayments([a, b], 2000);
    expect(plan.after).toBe(0);
    expect(plan.unspent).toBe(600);
  });
});

describe("statement dates", () => {
  it("counts today, then rolls to next month and over the year end", () => {
    expect(nextStatementDate(27, new Date(2026, 11, 27))).toEqual(new Date(2026, 11, 27));
    expect(nextStatementDate(5, new Date(2026, 11, 27))).toEqual(new Date(2027, 0, 5));
  });

  it("uses the last day of a month that is too short", () => {
    expect(nextStatementDate(31, new Date(2026, 3, 10))).toEqual(new Date(2026, 3, 30));
    expect(nextStatementDate(30, new Date(2026, 0, 31))).toEqual(new Date(2026, 1, 28));
  });

  it("pays three days before, crossing into the previous month", () => {
    // The old tool showed "Day -2" here.
    expect(payByDate(1, new Date(2026, 11, 10)).payBy).toEqual(new Date(2026, 11, 29));
  });

  it("says today when the lead time has already passed", () => {
    const today = new Date(2026, 11, 10, 15, 30);
    expect(payByDate(11, today).payBy).toEqual(new Date(2026, 11, 10));
  });
});
