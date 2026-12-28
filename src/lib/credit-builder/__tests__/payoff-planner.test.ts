import { formatMonths, planPayoff, type PayoffDebt } from "../payoff-planner";

const debt = (over: Partial<PayoffDebt>): PayoffDebt => ({
  id: "a",
  name: "A",
  type: "credit_card",
  balance: 1000,
  minimumPayment: 25,
  apr: 0,
  ...over,
});

const firstPaidInFull = (
  debts: PayoffDebt[],
  order: Parameters<typeof planPayoff>[2],
) => {
  const plan = planPayoff(debts, 500, order);
  if (plan.status !== "cleared") throw new Error(plan.status);
  const [first] = plan.months;
  return first.payments.reduce((a, b) => (b.amount > a.amount ? b : a)).id;
};

describe("planPayoff", () => {
  it("clears an interest-free debt in balance / budget months", () => {
    const plan = planPayoff([debt({})], 250, "avalanche");
    expect(plan).toMatchObject({ status: "cleared", totalInterest: 0 });
    if (plan.status !== "cleared") return;
    expect(plan.months.map((m) => m.remaining)).toEqual([750, 500, 250, 0]);
  });

  it("charges a twelfth of the APR each month before the payment", () => {
    // $1,000 at 12%: 1% is $10. Pay $510, owe $500. Then $5. Pay $505.
    const plan = planPayoff([debt({ apr: 12 })], 510, "avalanche");
    if (plan.status !== "cleared") throw new Error(plan.status);
    expect(plan.months).toHaveLength(2);
    expect(plan.months[0].remaining).toBeCloseTo(500);
    expect(plan.months[1].payments[0].amount).toBeCloseTo(505);
    expect(plan.totalInterest).toBeCloseTo(15);
  });

  it("puts the spare money where each order says", () => {
    const debts = [
      debt({ id: "small-loan", type: "loan", balance: 600, apr: 5 }),
      debt({ id: "card", balance: 900, apr: 10 }),
      debt({ id: "big-loan", type: "loan", balance: 3000, apr: 30 }),
    ];
    expect(firstPaidInFull(debts, "avalanche")).toBe("big-loan");
    expect(firstPaidInFull(debts, "snowball")).toBe("small-loan");
    expect(firstPaidInFull(debts, "cards-first")).toBe("card");
  });

  it("never spends more than the budget in a month", () => {
    const plan = planPayoff(
      [debt({ apr: 20 }), debt({ id: "b", apr: 25, balance: 400 })],
      120,
      "snowball",
    );
    if (plan.status !== "cleared") throw new Error(plan.status);
    for (const month of plan.months) {
      const spent = month.payments.reduce((sum, p) => sum + p.amount, 0);
      expect(spent).toBeLessThanOrEqual(120 + 1e-9);
    }
  });

  it("reports the minimum needed when the budget is below it", () => {
    expect(
      planPayoff([debt({}), debt({ id: "b", minimumPayment: 40 })], 60, "snowball"),
    ).toEqual({ status: "below-minimums", minimumNeeded: 65 });
  });

  it("says when interest outruns the budget", () => {
    // 60% APR on $10,000 is $500 a month.
    expect(
      planPayoff([debt({ balance: 10000, apr: 60 })], 100, "avalanche"),
    ).toEqual({ status: "never-clears" });
  });

  it("has nothing to plan without a balance", () => {
    expect(planPayoff([debt({ balance: 0 })], 0, "avalanche")).toEqual({
      status: "cleared",
      months: [],
      totalInterest: 0,
    });
  });
});

describe("formatMonths", () => {
  it.each([
    [0, "0 months"],
    [1, "1 month"],
    [12, "1 year"],
    [14, "1 year 2 months"],
    [24, "2 years"],
  ])("formats %i as %s", (months, text) => {
    expect(formatMonths(months)).toBe(text);
  });
});
