/**
 * Tests for the credit-repair plan builder.
 *
 * The plan is derived from the caller's own accounts. It must never carry a
 * number of points, a success percentage or a projected score, whatever the
 * analyzer hands it: on credit-repair advice those read as a promised result.
 */

import {
  buildRepairStrategy,
  emptyRepairStrategy,
  summariseUtilization,
} from "../repair-strategy";
import type { CreditReportItem } from "../ai-dispute-analyzer";

const card = (over: Partial<CreditReportItem> = {}): CreditReportItem => ({
  id: "item-1",
  type: "account",
  creditorName: "Example Bank",
  status: "open",
  balance: 6000,
  creditLimit: 10000,
  bureau: "experian",
  isNegative: false,
  ...over,
});

const collection = (over: Partial<CreditReportItem> = {}) =>
  card({
    type: "collection",
    status: "collection",
    creditLimit: undefined,
    isNegative: true,
    ...over,
  });

describe("summariseUtilization", () => {
  it("is balance over limit across open revolving accounts", () => {
    const snapshot = summariseUtilization([
      card({ id: "a", balance: 2000, creditLimit: 5000 }),
      card({ id: "b", balance: 2200, creditLimit: 5000 }),
    ]);
    expect(snapshot).toMatchObject({
      totalBalance: 4200,
      totalCreditLimit: 10000,
      utilizationPercentage: 42,
      revolvingAccounts: 2,
    });
  });

  it("ignores an account with no credit limit", () => {
    // A mortgage balance against a card limit is a meaningless ratio.
    expect(
      summariseUtilization([
        card({ id: "a", balance: 3000, creditLimit: 10000 }),
        card({ id: "b", balance: 250000, creditLimit: undefined }),
      ]),
    ).toMatchObject({ totalBalance: 3000, revolvingAccounts: 1 });
  });

  it("ignores closed accounts", () => {
    // A closed card contributes neither balance nor limit to the ratio.
    expect(
      summariseUtilization([card({ status: "closed" })]),
    ).toBeNull();
  });

  it("is null when there is nothing revolving to measure", () => {
    expect(summariseUtilization([])).toBeNull();
    expect(summariseUtilization([card({ creditLimit: 0 })])).toBeNull();
  });
});

describe("the utilization action", () => {
  const find = (items: CreditReportItem[]) =>
    buildRepairStrategy(items).prioritizedActions.find(
      (a) => a.category === "utilization",
    );

  it("states the paydown as a real subtraction against the real limit", () => {
    // 60% of a $10,000 limit down to 10% is a $5,000 paydown.
    const action = find([card()]);
    expect(action?.title).toBe("Bring card utilization down from 60% to 10%");
    expect(action?.description).toBe(
      "Across 1 revolving account you carry $6,000 against $10,000 of limit.",
    );
    expect(action?.steps[0]).toBe("Pay $5,000 across your revolving balances");
    expect(action?.cost).toContain("$5,000");
  });

  it("counts every revolving account", () => {
    expect(find([card(), card({ id: "b" })])?.description).toContain(
      "2 revolving accounts",
    );
  });

  it("is absent at or below target, and with nothing revolving", () => {
    expect(find([card({ balance: 500 })])).toBeUndefined();
    expect(find([card({ creditLimit: undefined })])).toBeUndefined();
  });
});

describe("dispute actions", () => {
  it("asks what to check, and says disputing is free", () => {
    const [action] = buildRepairStrategy([collection()]).prioritizedActions;
    expect(action.category).toBe("dispute");
    expect(action.title).toBe(
      "Review Example Bank — collection account, and dispute it if it is wrong",
    );
    expect(action.steps).toContain("Is this account yours?");
    expect(action.timeframe).toContain("30 days");
    expect(action.cost).toMatch(/^Free/);
  });

  it("never states a reason to dispute as a fact", () => {
    const { prioritizedActions } = buildRepairStrategy([collection()]);
    expect(JSON.stringify(prioritizedActions)).not.toMatch(
      /does not belong|is incorrect|are inaccurate|did not authorize/i,
    );
  });

  it("leaves out accounts in good standing", () => {
    expect(
      buildRepairStrategy([card({ creditLimit: undefined })]).prioritizedActions,
    ).toEqual([]);
  });

  it("puts collections and charge-offs first", () => {
    const late = { creditLimit: undefined, isNegative: true };
    const { prioritizedActions } = buildRepairStrategy([
      card({ id: "late", ...late }),
      card({ id: "charged-off", ...late, status: "charged_off" }),
      collection({ id: "collection" }),
    ]);
    expect(prioritizedActions.map((a) => [a.id, a.priority])).toEqual([
      ["charged-off", "critical"],
      ["collection", "critical"],
      ["late", "high"],
    ]);
  });
});

describe("no promised results", () => {
  const both = [collection(), card({ id: "card" })];

  it("carries no points, odds or scores", () => {
    expect(JSON.stringify(buildRepairStrategy(both))).not.toMatch(
      /impact|success|points|score/i,
    );
  });

  it("offers each approach only when there is something behind it", () => {
    const optionIds = (items: CreditReportItem[]) =>
      buildRepairStrategy(items).strategyOptimizations.map((o) => o.id);
    expect(optionIds(both)).toEqual([
      "strategy-dispute",
      "strategy-utilization",
      "strategy-combined",
    ]);
    expect(optionIds([collection()])).toEqual(["strategy-dispute"]);
    expect(optionIds([card()])).toEqual(["strategy-utilization"]);
  });
});

describe("with nothing to analyse", () => {
  it("is empty everywhere", () => {
    const empty = { prioritizedActions: [], strategyOptimizations: [] };
    expect(buildRepairStrategy([])).toEqual(empty);
    expect(emptyRepairStrategy()).toEqual(empty);
  });
});
