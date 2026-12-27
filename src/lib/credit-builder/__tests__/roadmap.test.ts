/**
 * `buildRoadmap` — the credit-building roadmap, derived.
 *
 * The route this serves read nothing. Every user got the same invented plan:
 * "Pay $1,200 toward Chase card (currently 78% utilization)", "Pay $800 toward
 * Discover card", a 665 target and a per-milestone success probability. These
 * tests assert the things that can only hold if the output came from the
 * caller's own rows — including that nothing names a creditor they do not have.
 */

import {
  buildRoadmap,
  completionRate,
  computeRoadmapScore,
  daysBetween,
  emptyRoadmap,
  scoreProgress,
  toCategory,
  toDifficulty,
  type BuilderActionRow,
  type ScorePoint,
} from "../roadmap";
import type { CreditReportItem } from "@/lib/credit-repair/ai-dispute-analyzer";

function action(over: Partial<BuilderActionRow> = {}): BuilderActionRow {
  return {
    id: "a-1",
    action_type: "payment",
    category: "payment_history",
    title: "Set up autopay",
    points_impact: 12,
    completed: false,
    completed_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

const SCORES: ScorePoint[] = [
  { bureau: "experian", score: 640, date: "2026-01-01T00:00:00.000Z" },
  { bureau: "experian", score: 668, date: "2026-04-01T00:00:00.000Z" },
];

const at = (bureau: string, score: number, day: string): ScorePoint => ({
  bureau,
  score,
  date: `${day}T00:00:00.000Z`,
});

/** A maxed revolving card: 4,000 of 5,000. */
function revolving(over: Partial<CreditReportItem> = {}): CreditReportItem {
  return {
    id: "acct-1",
    type: "account",
    bureau: "experian",
    creditorName: "Everyday Bank",
    accountType: "credit_card",
    status: "open",
    balance: 4000,
    creditLimit: 5000,
    dateOpened: "2020-01-01",
    isNegative: false,
    ...over,
  } as CreditReportItem;
}

describe("helpers", () => {
  it("maps free-text categories onto the five factors", () => {
    expect(toCategory("utilization")).toBe("utilization");
    expect(toCategory("credit-utilization")).toBe("utilization");
    expect(toCategory("payment history")).toBe("payment_history");
    expect(toCategory("credit mix")).toBe("credit_mix");
    expect(toCategory("credit age")).toBe("credit_age");
    expect(toCategory("new inquiry")).toBe("new_credit");
  });

  it("puts an unrecognised category in the broadest bucket, not a new one", () => {
    expect(toCategory("something else")).toBe("payment_history");
    expect(toCategory(null)).toBe("payment_history");
    expect(toCategory(undefined)).toBe("payment_history");
  });

  it("derives difficulty from the row's own point value", () => {
    expect(toDifficulty(30)).toBe("hard");
    expect(toDifficulty(25)).toBe("hard");
    expect(toDifficulty(10)).toBe("medium");
    expect(toDifficulty(9)).toBe("easy");
    expect(toDifficulty(0)).toBe("easy");
  });

  it("counts whole days and never goes negative", () => {
    expect(daysBetween("2026-01-01T00:00:00Z", "2026-01-31T00:00:00Z")).toBe(30);
    expect(daysBetween("2026-01-31T00:00:00Z", "2026-01-01T00:00:00Z")).toBe(0);
    expect(daysBetween("nonsense", "2026-01-01T00:00:00Z")).toBe(0);
  });

  it("reports no completion rate at all when there is no track record", () => {
    // 0% would read as "we predict you will fail" rather than "we do not know".
    expect(completionRate([])).toBeNull();
    expect(completionRate([action({ completed: false })])).toBe(0);
    expect(completionRate([action({ completed: true })])).toBe(100);
  });

  it("scores the roadmap as the share of point value already banked", () => {
    const items = [
      { impact: 30, completed: true },
      { impact: 10, completed: false },
    ] as Parameters<typeof computeRoadmapScore>[0];

    expect(computeRoadmapScore(items)).toBe(75);
    expect(computeRoadmapScore([])).toBe(0);
  });
});

describe("buildRoadmap", () => {
  it("returns nothing at all when there is no score on file", () => {
    // Every milestone is "reach N points"; with no baseline, N is invented.
    const roadmap = buildRoadmap({
      actions: [action()],
      scores: [],
      items: [revolving()],
    });

    expect(roadmap).toEqual(emptyRoadmap());
    expect(roadmap.milestones).toEqual([]);
    expect(roadmap.progressMetrics.targetScore).toBe(0);
  });

  it("measures progress from the caller's own first and latest score", () => {
    const roadmap = buildRoadmap({ actions: [action()], scores: SCORES, items: [] });

    expect(roadmap.progressMetrics.startingScore).toBe(640);
    expect(roadmap.progressMetrics.currentScore).toBe(668);
    expect(roadmap.progressMetrics.pointsGained).toBe(28);
    expect(roadmap.progressMetrics.daysElapsed).toBe(90); // Jan 1 -> Apr 1: 31 + 28 + 31
    expect(roadmap.progressMetrics.onTrack).toBe(true);
  });

  it("does not call a falling score on track", () => {
    const roadmap = buildRoadmap({
      actions: [action()],
      scores: [at("experian", 700, "2026-01-01"), at("experian", 660, "2026-04-01")],
      items: [],
    });

    expect(roadmap.progressMetrics.pointsGained).toBe(-40);
    expect(roadmap.progressMetrics.onTrack).toBe(false);
  });

  it("targets the current score plus the outstanding point value, nothing more", () => {
    const roadmap = buildRoadmap({
      actions: [
        action({ id: "a-1", points_impact: 20, completed: false }),
        action({ id: "a-2", points_impact: 15, completed: true }),
      ],
      scores: SCORES,
      items: [],
    });

    expect(roadmap.progressMetrics.targetScore).toBe(668 + 20);
  });

  it("gives a finished area no score still to be reached", () => {
    const roadmap = buildRoadmap({
      scores: SCORES,
      items: [],
      actions: [
        action({ id: "a-1", category: "payment_history", points_impact: 20, completed: false }),
        action({ id: "a-2", category: "credit_mix", points_impact: 10, completed: true }),
      ],
    });
    const finished = roadmap.milestones.find((m) => m.id === "milestone-credit_mix");
    expect(finished).toMatchObject({ status: "completed", targetScore: 668 });
  });

  // Milestone targets used to add every action's points, completed ones too,
  // so a milestone could sit above the roadmap's own target.
  it("sets milestone targets from outstanding points, ending at the roadmap's target", () => {
    const roadmap = buildRoadmap({
      actions: [
        action({ id: "a-1", category: "payment_history", points_impact: 20, completed: true }),
        action({ id: "a-2", category: "payment_history", points_impact: 10, completed: false }),
        action({ id: "a-3", category: "credit_mix", points_impact: 8, completed: false }),
      ],
      scores: SCORES,
      items: [],
    });

    expect(roadmap.milestones.map((m) => [m.id, m.targetScore])).toEqual([
      ["milestone-payment_history", 668 + 10],
      ["milestone-credit_mix", 668 + 10 + 8],
    ]);
    expect(roadmap.milestones.at(-1)?.targetScore).toBe(roadmap.progressMetrics.targetScore);
  });

  it("ranks actions by their recorded point value", () => {
    const roadmap = buildRoadmap({
      actions: [
        action({ id: "small", title: "Small", points_impact: 5 }),
        action({ id: "big", title: "Big", points_impact: 40 }),
      ],
      scores: SCORES,
      items: [],
    });

    expect(roadmap.prioritizedActions.map((a) => a.id)).toEqual(["big", "small"]);
    expect(roadmap.prioritizedActions[0].impact).toBe(40);
    expect(roadmap.prioritizedActions[0].priority).toBe("high");
  });

  it("treats a missing point value as zero rather than guessing one", () => {
    const roadmap = buildRoadmap({
      actions: [action({ points_impact: null })],
      scores: SCORES,
      items: [],
    });

    expect(roadmap.prioritizedActions[0].impact).toBe(0);
    expect(roadmap.progressMetrics.targetScore).toBe(668);
  });

  it("adds a utilization action computed from real balances", () => {
    const roadmap = buildRoadmap({
      actions: [],
      scores: SCORES,
      items: [revolving()],
    });

    const util = roadmap.prioritizedActions.find(
      (a) => a.id === "roadmap-utilization",
    );
    // 4,000 down to 10% of 5,000 = 500, so pay 3,500.
    expect(util?.description).toContain("$3,500");
    expect(util?.description).toContain("80%");
  });

  it("claims no point value for the utilization action", () => {
    // The recorded actions carry their own; estimating one here would be the
    // invented figure this module exists to remove.
    const roadmap = buildRoadmap({ actions: [], scores: SCORES, items: [revolving()] });

    expect(
      roadmap.prioritizedActions.find((a) => a.id === "roadmap-utilization")?.impact,
    ).toBe(0);
  });

  it("omits the utilization action when utilization is already at target", () => {
    const roadmap = buildRoadmap({
      actions: [],
      scores: SCORES,
      items: [revolving({ balance: 200 })], // 4%
    });

    expect(
      roadmap.prioritizedActions.some((a) => a.id === "roadmap-utilization"),
    ).toBe(false);
  });

  it("reports a milestone's completion share, not a forecast", () => {
    const roadmap = buildRoadmap({
      actions: [
        action({ id: "a-1", category: "payment_history", completed: true }),
        action({ id: "a-2", category: "payment_history", completed: false }),
      ],
      scores: SCORES,
      items: [],
    });

    const milestone = roadmap.milestones[0];
    expect(milestone.successProbability).toBe(50);
    expect(milestone.status).toBe("in_progress");
  });

  it("marks a milestone complete only when every action in it is done", () => {
    const roadmap = buildRoadmap({
      actions: [
        action({ id: "a-1", category: "credit_mix", completed: true }),
        action({ id: "a-2", category: "credit_mix", completed: true }),
      ],
      scores: SCORES,
      items: [],
    });

    expect(roadmap.milestones[0].status).toBe("completed");
    expect(roadmap.milestones[0].successProbability).toBe(100);
  });

  it("omits timeline predictions entirely with no completion history", () => {
    const roadmap = buildRoadmap({ actions: [], scores: SCORES, items: [revolving()] });

    expect(roadmap.timelinePredictions).toEqual([]);
  });

  it("uses the caller's own completion rate as timeline confidence", () => {
    const roadmap = buildRoadmap({
      actions: [
        action({ id: "a-1", category: "payment_history", completed: true }),
        action({ id: "a-2", category: "utilization", completed: false }),
        action({ id: "a-3", category: "utilization", completed: false }),
        action({ id: "a-4", category: "utilization", completed: true }),
      ],
      scores: SCORES,
      items: [],
    });

    // 2 of 4 completed.
    for (const prediction of roadmap.timelinePredictions) {
      expect(prediction.confidence).toBe(50);
    }
  });

  it("predicts only for milestones that are not already done", () => {
    const roadmap = buildRoadmap({
      actions: [
        action({ id: "a-1", category: "credit_mix", completed: true }),
        action({ id: "a-2", category: "utilization", completed: false }),
      ],
      scores: SCORES,
      items: [],
    });

    const names = roadmap.timelinePredictions.map((p) => p.milestone);
    expect(names).toContain("Credit utilization");
    expect(names).not.toContain("Credit mix");
  });

  it("names no creditor the caller does not have", () => {
    const roadmap = buildRoadmap({
      actions: [action()],
      scores: SCORES,
      items: [revolving()],
    });

    expect(JSON.stringify(roadmap)).not.toMatch(/Chase|Discover|Capital One/);
  });

  it("recommends nothing once every action is done", () => {
    const roadmap = buildRoadmap({
      actions: [action({ completed: true })],
      scores: SCORES,
      items: [],
    });

    expect(roadmap.strategyRecommendations).toEqual([]);
    expect(roadmap.nextSteps).toEqual([]);
    expect(roadmap.roadmapScore).toBe(100);
  });

  it("sums the outstanding point value into the one recommendation it makes", () => {
    const roadmap = buildRoadmap({
      actions: [
        action({ id: "a-1", points_impact: 20 }),
        action({ id: "a-2", points_impact: 12 }),
      ],
      scores: SCORES,
      items: [],
    });

    expect(roadmap.strategyRecommendations).toHaveLength(1);
    expect(roadmap.strategyRecommendations[0].expectedImpact).toBe(32);
  });
});

// credit_score_history holds one row per bureau per report. Progress used to
// take the oldest and newest rows overall, which can be different bureaus.
describe("scoreProgress", () => {
  it("compares each bureau with itself, never with another", () => {
    // Every bureau rises 10; overall, the oldest row is Experian's 700 and the
    // newest Equifax's 660, which read as a 40-point fall.
    const progress = scoreProgress([
      at("experian", 700, "2026-01-01"),
      at("equifax", 650, "2026-01-02"),
      at("transunion", 680, "2026-01-03"),
      at("transunion", 690, "2026-04-01"),
      at("experian", 710, "2026-04-02"),
      at("equifax", 660, "2026-04-03"),
    ]);

    expect(progress).toEqual({ startingScore: 677, currentScore: 687, daysElapsed: 92 });
  });

  it("orders each bureau's readings itself, whatever order they arrive in", () => {
    const progress = scoreProgress([
      at("experian", 720, "2026-04-01"),
      at("experian", 700, "2026-01-01"),
    ]);

    expect(progress?.startingScore).toBe(700);
    expect(progress?.currentScore).toBe(720);
  });

  it("counts a bureau with one reading as unchanged", () => {
    const progress = scoreProgress([
      at("experian", 700, "2026-01-01"),
      at("experian", 720, "2026-04-01"),
      at("equifax", 650, "2026-02-01"),
    ]);

    expect(progress).toEqual({ startingScore: 675, currentScore: 685, daysElapsed: 90 });
  });

  it("skips a reading whose date cannot be read", () => {
    const progress = scoreProgress([
      at("experian", 700, "2026-01-01"),
      { bureau: "equifax", score: 500, date: "not a date" },
    ]);

    expect(progress).toEqual({ startingScore: 700, currentScore: 700, daysElapsed: 0 });
  });

  it("has nothing to say with no reading", () => {
    expect(scoreProgress([])).toBeNull();
    expect(scoreProgress([{ bureau: "experian", score: 700, date: "" }])).toBeNull();
  });

  it("is what the roadmap reports", () => {
    const scores = [
      at("experian", 700, "2026-01-01"),
      at("equifax", 650, "2026-01-02"),
      at("experian", 710, "2026-04-02"),
      at("equifax", 660, "2026-04-03"),
    ];
    const { progressMetrics } = buildRoadmap({ actions: [action()], scores, items: [] });

    expect(progressMetrics).toMatchObject({
      startingScore: 675,
      currentScore: 685,
      pointsGained: 10,
      daysElapsed: 92,
      onTrack: true,
    });
  });
});
