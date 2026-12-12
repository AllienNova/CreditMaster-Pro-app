/**
 * Tests for the credit-repair strategy builder.
 *
 * The route this serves read nothing and handed every user the same invented
 * plan: a Capital One late payment at 85% success, a $1,200 medical collection,
 * an 82% overall success probability. G-010 then removed the per-reason
 * success rates and point estimates the analyzer itself carried. This module replaced it — but it arrived
 * carrying a fabrication of its own, and these tests exist mostly to pin the
 * boundaries where a number stops being derivable.
 *
 * The one that mattered: the utilization impact was taken from the simulator's
 * `scoreChange`, which is `projectedScore - currentScore` with `projectedScore`
 * floored at 300. A user with no score on file produced a `currentScore` of 0,
 * so a 70-point paydown was reported as a 300-point one.
 */

import {
  buildRepairStrategy,
  emptyRepairStrategy,
  summariseUtilization,
  type RepairAction,
  type RepairStrategyInput,
} from "../repair-strategy";
import type {
  CreditReportItem,
  DisputeAnalysisResult,
  DisputeReason,
  DisputeStrategy,
} from "../ai-dispute-analyzer";

const reason = (over: Partial<DisputeReason> = {}): DisputeReason => ({
  code: "NOT_MINE",
  description: "Account does not belong to the consumer",
  legalBasis: "FCRA 611(a)",
  priority: 6,
  timeToResolve: 30,
  ...over,
});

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

const strategy = (over: Partial<DisputeStrategy> = {}): DisputeStrategy => ({
  itemId: "item-1",
  recommendedReasons: [reason()],
  primaryReason: reason(),
  letterTemplate: "",
  supportingDocuments: ["Government-issued ID"],
  verificationFactors: [],
  estimatedImpact: { timeframe: "30 days" },
  aiAnalysis: "",
  alternativeStrategies: [],
  warnings: [],
  ...over,
});

const analysis = (over: Partial<DisputeAnalysisResult> = {}): DisputeAnalysisResult => ({
  items: [],
  strategies: [],
  prioritizedItems: [],
  overallImpact: {
    estimatedTimeframe: "30 days",
  },
  summary: "",
  ...over,
});

const input = (over: Partial<RepairStrategyInput> = {}): RepairStrategyInput => ({
  items: [],
  analysis: analysis(),
  currentScore: 620,
  ...over,
});

/** 60% utilisation on a single card — the paydown action's happy path. */
const utilizationOnly = (currentScore: number | null) =>
  input({ items: [card()], currentScore });

const utilizationAction = (actions: RepairAction[]) =>
  actions.find((a) => a.category === "utilization");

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

describe("the utilization impact", () => {
  it("reports the tier difference, not the distance from a floor of 300", () => {
    // THE REGRESSION. `scoreChange` would be 300 here, because the simulator
    // floors projectedScore at 300 and subtracts a currentScore of 0.
    const withoutScore = buildRepairStrategy(utilizationOnly(null));
    const action = utilizationAction(withoutScore.prioritizedActions)!;

    expect(action).toBeDefined();
    expect(action.impact).toBeLessThan(200);
    expect(action.impact).toBeGreaterThan(0);
  });

  it("gives the same figure with and without a score on file", () => {
    // The distance between two utilisation tiers does not depend on where the
    // user's score currently sits. If these ever diverge, the baseline has
    // leaked back into the impact.
    const withScore = utilizationAction(
      buildRepairStrategy(utilizationOnly(620)).prioritizedActions,
    )!;
    const withoutScore = utilizationAction(
      buildRepairStrategy(utilizationOnly(null)).prioritizedActions,
    )!;
    expect(withoutScore.impact).toBe(withScore.impact);
  });

  it("never claims more points than the 850 ceiling allows", () => {
    const near = buildRepairStrategy(utilizationOnly(840));
    const action = utilizationAction(near.prioritizedActions);
    if (action) expect(action.impact).toBeLessThanOrEqual(10);
  });

  it("recommends nothing when utilisation is already at or below target", () => {
    const strategyAt5 = buildRepairStrategy(
      input({ items: [card({ balance: 500, creditLimit: 10000 })] }),
    );
    expect(utilizationAction(strategyAt5.prioritizedActions)).toBeUndefined();
  });

  it("states the paydown as a real subtraction against the real limit", () => {
    const action = utilizationAction(
      buildRepairStrategy(utilizationOnly(620)).prioritizedActions,
    )!;
    // 60% of a $10,000 limit down to 10% is a $5,000 paydown.
    expect(action.estimatedCost).toBe("$5,000 paydown");
    expect(action.steps[0]).toContain("$5,000");
  });
});

describe("dispute actions", () => {
  const withDispute = () =>
    buildRepairStrategy(
      input({
        items: [card({ status: "collection", isNegative: true })],
        analysis: analysis({
          strategies: [strategy()],
          prioritizedItems: ["item-1"],
          overallImpact: { estimatedTimeframe: "30 days" },
        }),
      }),
    );

  it("carries no point impact and no success probability (G-010)", () => {
    const action = withDispute().prioritizedActions.find(
      (a) => a.category === "dispute",
    )!;
    expect(action.impact).toBeNull();
    expect(action).not.toHaveProperty("successProbability");
    expect(action.timeframe).toBe("30 days");
  });

  it("rates effort from the documents the dispute needs", () => {
    const action = withDispute().prioritizedActions.find(
      (a) => a.category === "dispute",
    )!;
    // One document (an ID) beyond nothing else: easy.
    expect(action.difficulty).toBe("easy");
  });

  it("puts no success rate or dispute point figure into any strategy text", () => {
    const result = withDispute();
    const text = JSON.stringify({
      options: result.strategyOptimizations,
      quickWins: result.quickWins,
    });
    expect(text).not.toMatch(/success/i);
    expect(text).not.toMatch(/Up to \d+ points/);
    for (const option of result.strategyOptimizations) {
      expect(option).not.toHaveProperty("successRate");
    }
    expect(result).not.toHaveProperty("repairScore");
    expect(result.successMetrics).not.toHaveProperty("overallSuccessProbability");
    expect(result.successMetrics).not.toHaveProperty("confidenceLevel");
  });

  it("makes no point prediction for a dispute, even with a score on file", () => {
    expect(withDispute().impactPredictions).toEqual([]);
  });

  it("states the statutory cost rather than quoting a price", () => {
    const action = withDispute().prioritizedActions.find(
      (a) => a.category === "dispute",
    )!;
    expect(action.estimatedCost).toMatch(/\$0 — bureaus must investigate/);
  });

  it("rates a collection critical regardless of its rank", () => {
    const action = withDispute().prioritizedActions.find(
      (a) => a.category === "dispute",
    )!;
    expect(action.priority).toBe("critical");
  });

  it("carries the analyzer's documents as steps, unpadded", () => {
    const bare = buildRepairStrategy(
      input({
        items: [card()],
        analysis: analysis({
          strategies: [strategy({ supportingDocuments: [] })],
          prioritizedItems: ["item-1"],
        }),
      }),
    );
    const action = bare.prioritizedActions.find((a) => a.category === "dispute")!;
    expect(action.steps).toEqual([]);
  });
});

describe("score-dependent output", () => {
  it("omits predictions and the timeline when no score is on file", () => {
    // Anchoring a projection to an invented baseline is what the hardcoded
    // 620-to-720 climb did.
    const result = buildRepairStrategy(utilizationOnly(null));
    expect(result.impactPredictions).toEqual([]);
    expect(result.timelineEstimates).toEqual([]);
  });

  it("says why they are missing rather than leaving them blank", () => {
    const result = buildRepairStrategy(utilizationOnly(null));
    expect(result.successMetrics.riskFactors).toContain(
      "No credit score on file, so point projections are unavailable until one is recorded",
    );
  });

  it("builds predictions from the real recorded score", () => {
    const result = buildRepairStrategy(utilizationOnly(620));
    expect(result.impactPredictions).toHaveLength(1);
    const prediction = result.impactPredictions[0];
    expect(prediction.currentScore).toBe(620);
    expect(prediction.predictedScore).toBe(620 + prediction.scoreIncrease);
  });

  it("never predicts past 850", () => {
    const result = buildRepairStrategy(utilizationOnly(845));
    for (const prediction of result.impactPredictions) {
      expect(prediction.predictedScore).toBeLessThanOrEqual(850);
    }
  });
});

describe("buildRepairStrategy, overall", () => {
  it("returns an empty, non-committal strategy for an empty report", () => {
    const result = buildRepairStrategy(input());
    expect(result.prioritizedActions).toEqual([]);
    expect(result.successMetrics.estimatedTimeframe).toBe("No actions identified");
  });

  it("keeps the analyzer's dispute order and puts the paydown after it", () => {
    const result = buildRepairStrategy(
      input({
        items: [
          card({ id: "util", balance: 6000, creditLimit: 10000 }),
          card({ id: "d1", status: "collection", isNegative: true, creditLimit: undefined }),
          card({ id: "d2", status: "collection", isNegative: true, creditLimit: undefined }),
        ],
        analysis: analysis({
          strategies: [strategy({ itemId: "d1" }), strategy({ itemId: "d2" })],
          prioritizedItems: ["d2", "d1"],
        }),
      }),
    );
    expect(result.prioritizedActions.map((a) => a.id)).toEqual([
      "d2",
      "d1",
      "utilization-paydown",
    ]);
  });

  it("never exposes a negotiation or authorized-user action", () => {
    // Both turn on a third party's discretionary decision. The old route put
    // them at 72% and 65%.
    const result = buildRepairStrategy(utilizationOnly(620));
    for (const action of result.prioritizedActions) {
      expect(action.category).not.toBe("negotiation");
      expect(action.title).not.toMatch(/authorized user/i);
      expect(action.title).not.toMatch(/pay.?for.?delete/i);
      expect(action.title).not.toMatch(/goodwill/i);
    }
  });

  it("caps the headline increase at the distance to 850", () => {
    const result = buildRepairStrategy(utilizationOnly(845));
    expect(result.successMetrics.estimatedScoreIncrease).toBeLessThanOrEqual(5);
  });

  it("never reports a negative headline increase", () => {
    const result = buildRepairStrategy(utilizationOnly(850));
    expect(result.successMetrics.estimatedScoreIncrease).toBeGreaterThanOrEqual(0);
  });
});

describe("emptyRepairStrategy", () => {
  it("is empty everywhere, with no invented baseline", () => {
    const empty = emptyRepairStrategy();
    expect(empty.prioritizedActions).toEqual([]);
    expect(empty.impactPredictions).toEqual([]);
    expect(empty.timelineEstimates).toEqual([]);
    expect(empty.strategyOptimizations).toEqual([]);
    expect(empty.quickWins).toEqual([]);
    expect(empty).not.toHaveProperty("repairScore");
    expect(empty.successMetrics).not.toHaveProperty("overallSuccessProbability");
    expect(empty.successMetrics.estimatedScoreIncrease).toBe(0);
  });
});
