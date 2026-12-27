/**
 * Builds the credit-building roadmap rendered on `/credit-builder` from the
 * caller's own recorded actions and their own score history.
 *
 * WHY THIS MODULE EXISTS
 *
 * The route it serves performed no data access at all. Every user received the
 * same invented roadmap: "Pay $1,200 toward Chase card (currently 78%
 * utilization)", "Pay $800 toward Discover card", a 665 target, a 30-day
 * estimate and a per-milestone "success probability". None of it was read from
 * anything, and it named two creditors most users do not have.
 *
 * WHAT IS DERIVED, AND FROM WHAT
 *
 * - Actions are the caller's own `credit_builder_actions` rows. `impact` is
 *   that row's `points_impact`; nothing here estimates one.
 * - `progressMetrics` comes from the caller's `credit_score_history`, one row
 *   per bureau per report. Each bureau's first reading is compared with its own
 *   latest, never with another bureau's (`scoreProgress`), and the figures are
 *   the mean over the bureaus on file.
 * - The utilization milestone is arithmetic on real balances and limits, using
 *   the same `summariseUtilization` the repair strategy uses, so the two
 *   screens cannot disagree about the caller's utilization.
 *
 * WHAT THE TWO PERCENTAGES ACTUALLY ARE
 *
 * The UI used to render "N% success" and "N% confidence" against invented
 * numbers, which reads as a prediction about what the bureaus will do. Neither
 * is that, and both are now measured:
 *
 * - a milestone's `successProbability` is **the share of that milestone's own
 *   actions the caller has already completed** — progress, not a forecast. The
 *   component labels it "complete" accordingly.
 * - a timeline `confidence` is the share of the caller's *past* builder actions
 *   they finished. It is a statement about this user's track record, which is
 *   the only evidence available, and it is absent when they have no track
 *   record rather than defaulted to a comfortable number.
 *
 * WHAT IS DELIBERATELY ABSENT
 *
 * - Any roadmap at all when there is no score on file. Every milestone is
 *   expressed as "reach N points", and with no baseline that is a number
 *   invented to look like a plan.
 * - Dated predictions. `estimatedDate` is derived from a stated per-action
 *   reporting window, not from a model nobody trained.
 */

import {
  summariseUtilization,
  type UtilizationSnapshot,
} from "@/lib/credit-repair/repair-strategy";
import type { CreditReportItem } from "@/lib/credit-repair/ai-dispute-analyzer";

/** A row of `public.credit_builder_actions`. */
export interface BuilderActionRow {
  id: string;
  action_type: string | null;
  category: string | null;
  title: string;
  points_impact: number | null;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
}

/** A row of `public.credit_score_history`: one bureau's score at one time. */
export interface ScorePoint {
  bureau: string;
  score: number;
  date: string;
}

export interface RoadmapInput {
  actions: BuilderActionRow[];
  /** Any order, any bureaus. Empty when the caller has no score on file. */
  scores: ScorePoint[];
  items: CreditReportItem[];
}

export type ActionCategory =
  | "payment_history"
  | "utilization"
  | "credit_mix"
  | "credit_age"
  | "new_credit";

export interface RoadmapMilestone {
  id: string;
  title: string;
  description: string;
  targetScore: number;
  estimatedDays: number;
  actions: string[];
  priority: "high" | "medium" | "low";
  status: "completed" | "in_progress" | "upcoming";
  /** Share of this milestone's own actions already completed. Not a forecast. */
  successProbability: number;
}

export interface TimelinePrediction {
  milestone: string;
  currentScore: number;
  targetScore: number;
  estimatedDate: string;
  /** The caller's own completion rate on past actions. */
  confidence: number;
  requiredActions: number;
}

export interface ActionItem {
  id: string;
  title: string;
  description: string;
  impact: number;
  difficulty: "easy" | "medium" | "hard";
  timeToComplete: string;
  priority: "high" | "medium" | "low";
  category: ActionCategory;
  completed: boolean;
}

export interface ProgressMetrics {
  currentScore: number;
  startingScore: number;
  targetScore: number;
  pointsGained: number;
  daysElapsed: number;
  estimatedDaysRemaining: number;
  completionPercentage: number;
  onTrack: boolean;
}

export interface StrategyRecommendation {
  id: string;
  strategy: string;
  description: string;
  expectedImpact: number;
  timeframe: string;
  difficulty: "easy" | "medium" | "hard";
  steps: string[];
}

export interface CreditRoadmap {
  milestones: RoadmapMilestone[];
  timelinePredictions: TimelinePrediction[];
  prioritizedActions: ActionItem[];
  progressMetrics: ProgressMetrics;
  strategyRecommendations: StrategyRecommendation[];
  roadmapScore: number;
  nextSteps: string[];
}

/**
 * A revolving balance reports at statement close, so one cycle is the shortest
 * window in which any action can be visible to a bureau. Used to turn a count
 * of outstanding actions into an estimate, and stated rather than tuned.
 */
const DAYS_PER_ACTION = 30;

/** FICO's strongest practical utilization band, matching the repair strategy. */
const TARGET_UTILIZATION = 0.1;

const CATEGORY_LABELS: Record<ActionCategory, string> = {
  payment_history: "Payment history",
  utilization: "Credit utilization",
  credit_mix: "Credit mix",
  credit_age: "Credit age",
  new_credit: "New credit",
};

/** Rows carry free text; anything unrecognised becomes the broadest bucket. */
export function toCategory(raw: string | null | undefined): ActionCategory {
  const value = (raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (value.includes("utiliz")) return "utilization";
  if (value.includes("payment")) return "payment_history";
  if (value.includes("mix")) return "credit_mix";
  if (value.includes("age") || value.includes("history_length")) return "credit_age";
  if (value.includes("new") || value.includes("inquir")) return "new_credit";
  return "payment_history";
}

/**
 * Difficulty from the row's own point value.
 *
 * A high-impact action is a bigger ask; that is the only signal the table
 * carries, and inventing a per-action difficulty would be inventing data.
 */
export function toDifficulty(points: number): "easy" | "medium" | "hard" {
  if (points >= 25) return "hard";
  if (points >= 10) return "medium";
  return "easy";
}

function toPriority(points: number): "high" | "medium" | "low" {
  if (points >= 25) return "high";
  if (points >= 10) return "medium";
  return "low";
}

/** Whole days between two ISO timestamps, never negative. */
export function daysBetween(from: string, to: string): number {
  const a = new Date(from).getTime();
  const b = new Date(to).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

const pointsOf = (row: BuilderActionRow) =>
  typeof row.points_impact === "number" && Number.isFinite(row.points_impact)
    ? Math.max(0, row.points_impact)
    : 0;

/**
 * The caller's own completion rate across every builder action they have.
 *
 * `null` when they have none — there is no track record to report, and 0%
 * would read as "we predict you will fail" rather than "we do not know".
 */
export function completionRate(actions: BuilderActionRow[]): number | null {
  if (actions.length === 0) return null;
  const done = actions.filter((a) => a.completed).length;
  return Math.round((done / actions.length) * 100);
}

function toActionItem(row: BuilderActionRow): ActionItem {
  const impact = pointsOf(row);
  const category = toCategory(row.category ?? row.action_type);
  return {
    id: row.id,
    title: row.title,
    description: `${CATEGORY_LABELS[category]} — worth ${impact} point${impact === 1 ? "" : "s"} on your report.`,
    impact,
    difficulty: toDifficulty(impact),
    timeToComplete: `${DAYS_PER_ACTION} days`,
    priority: toPriority(impact),
    category,
    completed: row.completed,
  };
}

/**
 * The utilization action, when the caller has revolving balances above target.
 *
 * Returned as a row-shaped action so it ranks alongside the recorded ones. Its
 * id is stable and namespaced so it cannot collide with a table row.
 */
function utilizationAction(
  snapshot: UtilizationSnapshot,
): ActionItem | null {
  if (snapshot.utilizationPercentage <= TARGET_UTILIZATION * 100) return null;

  const paydown = Math.round(
    snapshot.totalBalance - snapshot.totalCreditLimit * TARGET_UTILIZATION,
  );
  if (paydown <= 0) return null;

  return {
    id: "roadmap-utilization",
    title: `Reduce revolving utilization to ${TARGET_UTILIZATION * 100}%`,
    description:
      `Pay down $${paydown.toLocaleString()} across ${snapshot.revolvingAccounts} ` +
      `revolving account${snapshot.revolvingAccounts === 1 ? "" : "s"}, ` +
      `currently at ${snapshot.utilizationPercentage}%.`,
    // No points claimed: the recorded actions carry their own, and estimating
    // one for this would be the invented figure this module exists to remove.
    impact: 0,
    difficulty: "medium",
    timeToComplete: `${DAYS_PER_ACTION * 2} days`,
    priority: "high",
    category: "utilization",
    completed: false,
  };
}

function buildMilestones(
  actions: ActionItem[],
  currentScore: number,
): RoadmapMilestone[] {
  const byCategory = new Map<ActionCategory, ActionItem[]>();
  for (const action of actions) {
    const bucket = byCategory.get(action.category) ?? [];
    bucket[bucket.length] = action;
    byCategory.set(action.category, bucket);
  }

  const milestones: RoadmapMilestone[] = [];
  let cumulative = 0;

  const ordered = [...byCategory.entries()].sort(
    (a, b) =>
      b[1].reduce((sum, x) => sum + x.impact, 0) -
      a[1].reduce((sum, x) => sum + x.impact, 0),
  );

  for (const [category, group] of ordered) {
    const points = group.reduce((sum, a) => sum + a.impact, 0);
    // Only what is still to do: a completed action's points are already in
    // the current score, and counting them again put every milestone above
    // the roadmap's own target.
    cumulative += group
      .filter((a) => !a.completed)
      .reduce((sum, a) => sum + a.impact, 0);
    const done = group.filter((a) => a.completed).length;
    const isFinished = done === group.length;

    milestones[milestones.length] = {
      id: `milestone-${category}`,
      title: CATEGORY_LABELS[category],
      description: `${group.length} recorded action${group.length === 1 ? "" : "s"} in this area.`,
      // A finished area's points are in the current score; the areas before it
      // may still be ahead.
      targetScore: isFinished ? currentScore : currentScore + cumulative,
      estimatedDays: group.filter((a) => !a.completed).length * DAYS_PER_ACTION,
      actions: group.map((a) => a.title),
      priority: toPriority(points),
      status:
        isFinished
          ? "completed"
          : done > 0
            ? "in_progress"
            : "upcoming",
      successProbability: Math.round((done / group.length) * 100),
    };
  }

  return milestones;
}

/**
 * `roadmapScore` — an explicit definition rather than a number that felt right.
 *
 * The share of the caller's total recorded point value they have already
 * banked. A caller with no actions has no roadmap to score, and gets 0.
 */
export function computeRoadmapScore(actions: ActionItem[]): number {
  const total = actions.reduce((sum, a) => sum + a.impact, 0);
  if (total === 0) return 0;
  const done = actions
    .filter((a) => a.completed)
    .reduce((sum, a) => sum + a.impact, 0);
  return Math.round((done / total) * 100);
}

export function emptyRoadmap(): CreditRoadmap {
  return {
    milestones: [],
    timelinePredictions: [],
    prioritizedActions: [],
    progressMetrics: {
      currentScore: 0,
      startingScore: 0,
      targetScore: 0,
      pointsGained: 0,
      daysElapsed: 0,
      estimatedDaysRemaining: 0,
      completionPercentage: 0,
      onTrack: false,
    },
    strategyRecommendations: [],
    roadmapScore: 0,
    nextSteps: [],
  };
}

export interface ScoreProgress {
  startingScore: number;
  currentScore: number;
  daysElapsed: number;
}

/**
 * Where the caller's score started and where it is now.
 *
 * Each bureau's first reading is compared with its own latest. The oldest and
 * newest rows overall can belong to different bureaus, which report different
 * scores for the same person: a 10-point rise at every bureau could read as a
 * 50-point fall. A bureau with one reading counts as unchanged. The figures
 * are the mean, over the bureaus on file, of each one's first and latest
 * score; the gain is their difference, so the three numbers agree on screen.
 * `null` when there is no reading at all.
 */
export function scoreProgress(scores: ScorePoint[]): ScoreProgress | null {
  const byBureau = new Map<string, ScorePoint[]>();
  for (const point of scores) {
    if (!Number.isFinite(Date.parse(point.date))) continue;
    const readings = byBureau.get(point.bureau) ?? [];
    readings[readings.length] = point;
    byBureau.set(point.bureau, readings);
  }
  if (byBureau.size === 0) return null;

  let starts = 0;
  let latest = 0;
  let firstDate = "";
  let lastDate = "";
  for (const readings of byBureau.values()) {
    const ordered = [...readings].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    const first = ordered[0];
    const last = ordered[ordered.length - 1];
    starts += first.score;
    latest += last.score;
    if (!firstDate || Date.parse(first.date) < Date.parse(firstDate)) firstDate = first.date;
    if (!lastDate || Date.parse(last.date) > Date.parse(lastDate)) lastDate = last.date;
  }

  return {
    startingScore: Math.round(starts / byBureau.size),
    currentScore: Math.round(latest / byBureau.size),
    daysElapsed: daysBetween(firstDate, lastDate),
  };
}

export function buildRoadmap(input: RoadmapInput): CreditRoadmap {
  const { actions, scores, items } = input;

  // Every milestone is "reach N points". With no baseline, N is a number
  // invented to look like a plan.
  const progress = scoreProgress(scores);
  if (!progress) return emptyRoadmap();
  const { startingScore, currentScore, daysElapsed } = progress;

  const recorded = actions.map(toActionItem);
  const snapshot = summariseUtilization(items);
  const extra = snapshot ? utilizationAction(snapshot) : null;

  const all = [...recorded, ...(extra ? [extra] : [])].sort(
    (a, b) => b.impact - a.impact,
  );
  const outstanding = all.filter((a) => !a.completed);
  const remainingPoints = outstanding.reduce((sum, a) => sum + a.impact, 0);

  const rate = completionRate(actions);
  const milestones = buildMilestones(all, currentScore);

  const timelinePredictions: TimelinePrediction[] =
    rate === null
      ? []
      : milestones
          .filter((m) => m.status !== "completed")
          .map((m) => ({
            milestone: m.title,
            currentScore,
            targetScore: m.targetScore,
            estimatedDate: new Date(
              Date.now() + m.estimatedDays * 86_400_000,
            ).toISOString(),
            confidence: rate,
            requiredActions: m.actions.length,
          }));

  const strategyRecommendations: StrategyRecommendation[] = outstanding.length
    ? [
        {
          id: "strategy-highest-impact",
          strategy: "Work the highest-impact actions first",
          description: `Your ${outstanding.length} outstanding action${
            outstanding.length === 1 ? "" : "s"
          } are worth ${remainingPoints} point${remainingPoints === 1 ? "" : "s"} in total.`,
          expectedImpact: remainingPoints,
          timeframe: `${outstanding.length * DAYS_PER_ACTION} days`,
          difficulty: toDifficulty(remainingPoints),
          steps: outstanding.slice(0, 3).map((a) => a.title),
        },
      ]
    : [];

  return {
    milestones,
    timelinePredictions,
    prioritizedActions: all,
    progressMetrics: {
      currentScore,
      startingScore,
      targetScore: currentScore + remainingPoints,
      pointsGained: currentScore - startingScore,
      daysElapsed,
      estimatedDaysRemaining: outstanding.length * DAYS_PER_ACTION,
      completionPercentage: computeRoadmapScore(all),
      // A real comparison against the caller's own starting point, not a
      // verdict dressed up as one.
      onTrack: currentScore >= startingScore,
    },
    strategyRecommendations,
    roadmapScore: computeRoadmapScore(all),
    nextSteps: outstanding.slice(0, 3).map((a) => a.title),
  };
}
