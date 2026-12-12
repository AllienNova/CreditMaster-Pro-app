/**
 * Builds the credit-repair strategy rendered on `/credit-repair` from the
 * caller's own accounts and their own recorded score.
 *
 * WHY THIS MODULE EXISTS
 *
 * The route it serves performed no data access at all. Every user received the
 * same invented plan: a "Capital One" late payment at 85% success, a $1,200
 * medical collection to settle, an $8,700 paydown, a 620 score climbing to 720,
 * and an "82% overall success probability". None of it was read from anything.
 * A fabricated success probability attached to FCRA dispute advice is the most
 * harmful item in that class, so every number here is either derived from the
 * caller's rows or omitted.
 *
 * WHAT IS DERIVED, AND FROM WHAT
 *
 * - Dispute actions come from `AIDisputeAnalyzer`, which is deterministic and
 *   keys off each account's real type, status, open date and payment history.
 *   Their order, `timeframe` and `steps` are that analyzer's output. A dispute
 *   carries no point impact and no success probability: whether a bureau
 *   corrects an item is its finding to make, and no outcome data exists that
 *   could support a figure (G-010). `impact` is null for every dispute.
 * - The utilization action is arithmetic on real balances and limits, and its
 *   point impact comes from `CreditScoreSimulator`, the utilization model this
 *   codebase already uses. The paydown figure is a real subtraction, not a
 *   round number chosen to look plausible.
 * - `impactPredictions` and `timelineEstimates` start from a real recorded
 *   score. With no score on file they are empty rather than anchored to an
 *   invented baseline, which is what the 620 above was.
 * - There is no overall success probability, confidence level or "repair
 *   score". Each was a weighted average of per-reason success rates that no
 *   outcome data supported (G-010), so all three were removed.
 *
 * WHAT IS DELIBERATELY ABSENT
 *
 * - Negotiation actions — pay-for-delete, goodwill adjustment. Both turn on a
 *   creditor's discretionary decision that nothing in this system can predict.
 *   The old code asserted 72% and 65%.
 * - Authorized-user tradelines. Requires knowing somebody will add this user to
 *   an aged account. Not derivable from any table.
 * - Per-phase milestone schedules beyond the actions themselves. The statutory
 *   window is known; a week-by-week plan is not.
 */

import {
  effortFromDocuments,
  type CreditReportItem,
  type DisputeAnalysisResult,
  type DisputeStrategy,
} from "./ai-dispute-analyzer";
import { describeItem } from "./credit-account-items";
import {
  CreditScoreSimulator,
  type CreditProfile,
} from "@/lib/credit/services/CreditScoreSimulator";

export interface RepairAction {
  id: string;
  title: string;
  description: string;
  category:
    | "dispute"
    | "negotiation"
    | "utilization"
    | "payment_history"
    | "credit_building";
  /**
   * Modelled score change in points, from `CreditScoreSimulator`, or null when
   * nothing supports a figure (every dispute).
   */
  impact: number | null;
  timeframe: string;
  difficulty: "easy" | "medium" | "hard";
  priority: "critical" | "high" | "medium" | "low";
  steps: string[];
  estimatedCost: string;
  /** Days until the action can be expected to report. Drives phase bucketing. */
  timeframeDays: number;
}

export interface ImpactPrediction {
  action: string;
  currentScore: number;
  predictedScore: number;
  scoreIncrease: number;
  timeToImpact: string;
}

export interface TimelineEstimate {
  phase: string;
  duration: string;
  actions: string[];
  expectedScoreRange: { min: number; max: number };
  milestones: string[];
}

export interface SuccessMetrics {
  /** Sum of the modelled (non-null) action impacts only. */
  estimatedScoreIncrease: number;
  estimatedTimeframe: string;
  riskFactors: string[];
}

export interface StrategyOptimization {
  id: string;
  strategy: string;
  description: string;
  pros: string[];
  cons: string[];
  bestFor: string[];
  expectedOutcome: string;
}

export interface RepairStrategy {
  prioritizedActions: RepairAction[];
  impactPredictions: ImpactPrediction[];
  timelineEstimates: TimelineEstimate[];
  successMetrics: SuccessMetrics;
  strategyOptimizations: StrategyOptimization[];
  quickWins: string[];
}

export interface UtilizationSnapshot {
  totalBalance: number;
  totalCreditLimit: number;
  utilizationPercentage: number;
  revolvingAccounts: number;
}

export interface RepairStrategyInput {
  items: CreditReportItem[];
  analysis: DisputeAnalysisResult;
  /** Most recently recorded score, or null when the user has none on file. */
  currentScore: number | null;
}

/** FICO's strongest practical utilization band; 0-1% is not a usable target. */
const TARGET_UTILIZATION = 0.1;

/**
 * Revolving balances report at statement close, so two cycles is the window in
 * which a paydown is reliably visible on all three bureaus. Used only to place
 * the action in a phase; the displayed wording comes from the simulator.
 */
const UTILIZATION_REPORTING_DAYS = 60;

const SCORE_CEILING = 850;

/**
 * Only open accounts carrying a positive limit are revolving for utilization
 * purposes. A closed card contributes neither balance nor limit to the ratio
 * the bureaus compute.
 */
export function summariseUtilization(
  items: CreditReportItem[],
): UtilizationSnapshot | null {
  const revolving = items.filter(
    (item) =>
      item.status === "open" &&
      typeof item.creditLimit === "number" &&
      item.creditLimit > 0,
  );
  if (revolving.length === 0) return null;

  const totalCreditLimit = revolving.reduce(
    (sum, item) => sum + (item.creditLimit ?? 0),
    0,
  );
  const totalBalance = revolving.reduce(
    (sum, item) => sum + (item.balance ?? 0),
    0,
  );
  if (totalCreditLimit <= 0) return null;

  return {
    totalBalance,
    totalCreditLimit,
    utilizationPercentage: (totalBalance / totalCreditLimit) * 100,
    revolvingAccounts: revolving.length,
  };
}

/**
 * Severity first, rank second. A collection or charge-off is materially worse
 * than a late payment regardless of where the analyzer ranked it, and that is a
 * real property of the row rather than a label applied for emphasis.
 */
function toPriority(
  item: CreditReportItem | undefined,
  rank: number,
): RepairAction["priority"] {
  if (item?.status === "collection" || item?.status === "charged_off") {
    return "critical";
  }
  if (rank === 0) return "high";
  if (rank < 3) return "medium";
  return "low";
}

function toDisputeAction(
  strategy: DisputeStrategy,
  item: CreditReportItem | undefined,
  rank: number,
): RepairAction {
  const label = item ? describeItem(item) : strategy.itemId;
  return {
    id: strategy.itemId,
    title: `Dispute ${label}`,
    description: strategy.primaryReason.description,
    category: "dispute",
    // No outcome data supports a point figure for a dispute (G-010).
    impact: null,
    timeframe: `${strategy.primaryReason.timeToResolve} days`,
    timeframeDays: strategy.primaryReason.timeToResolve,
    difficulty: effortFromDocuments(strategy.supportingDocuments),
    priority: toPriority(item, rank),
    // The analyzer names the documents this reason actually requires. Where it
    // names none, the step list stays empty rather than being padded.
    steps: strategy.supportingDocuments,
    // A statement of law, not a quoted price: the FCRA obliges bureaus to
    // investigate a consumer dispute at no charge.
    estimatedCost: "$0 — bureaus must investigate disputes free under the FCRA",
  };
}

/**
 * The simulator is asked for exactly one action, `pay_down_debt`, whose impact
 * depends solely on the three utilization fields. The remaining `CreditProfile`
 * fields are not read on that path and are filled from the items where they are
 * knowable and left at zero where they are not, rather than guessed.
 *
 * ## Why this reads `changeBreakdown`, not `scoreChange`
 *
 * `simulateActions` returns `scoreChange = projectedScore - currentScore`, and
 * floors `projectedScore` at 300. Pass the 0 that a user with no score on file
 * produces, and the floor turns a 70-point paydown into a 300-point one.
 * Measured against the real simulator, not reasoned about:
 *
 *     currentScore=  0   projected=300   scoreChange=300
 *     currentScore=620   projected=690   scoreChange=70
 *
 * `changeBreakdown` carries the raw per-factor impact instead — the distance
 * between two utilization tiers, which is what the model actually computed and
 * which does not depend on where the user's score sits. The 850 ceiling is
 * applied here, and only when there is a real score to apply it against.
 */
function toUtilizationAction(
  snapshot: UtilizationSnapshot,
  items: CreditReportItem[],
  currentScore: number | null,
  simulator: CreditScoreSimulator,
): RepairAction | null {
  const targetBalance = snapshot.totalCreditLimit * TARGET_UTILIZATION;
  const paydown = snapshot.totalBalance - targetBalance;
  if (paydown <= 0) return null;

  const profile: CreditProfile = {
    // Reaches the simulator only through the projected-score clamp, which this
    // function no longer reads. The impact is taken from `changeBreakdown`.
    currentScore: currentScore ?? 0,
    totalCreditLimit: snapshot.totalCreditLimit,
    totalBalance: snapshot.totalBalance,
    numberOfAccounts: items.length,
    oldestAccountAgeMonths: 0,
    averageAccountAgeMonths: 0,
    hardInquiriesLast12Months: 0,
    latePaymentsLast24Months: 0,
    collectionsCount: items.filter((i) => i.status === "collection").length,
    bankruptcyOnRecord: false,
    utilizationPercentage: snapshot.utilizationPercentage,
  };

  const result = simulator.simulateAction(profile, {
    type: "pay_down_debt",
    amount: paydown,
  });

  // The raw per-factor impact, before the simulator floors the projected score
  // at 300 and subtracts the baseline from it.
  const rawImpact = result.changeBreakdown.reduce((sum, b) => sum + b.impact, 0);

  // Already in the strongest band this model rewards: nothing to recommend.
  if (rawImpact <= 0) return null;

  // A real score cannot be pushed past 850. With no score on file there is no
  // ceiling to apply, and the tier difference stands on its own.
  const impact =
    currentScore === null
      ? rawImpact
      : Math.min(rawImpact, Math.max(0, SCORE_CEILING - currentScore));
  if (impact <= 0) return null;

  const rounded = Math.round(paydown);
  return {
    id: "utilization-paydown",
    title: `Reduce card utilization from ${snapshot.utilizationPercentage.toFixed(0)}% to ${TARGET_UTILIZATION * 100}%`,
    description: `Across ${snapshot.revolvingAccounts} revolving ${snapshot.revolvingAccounts === 1 ? "account" : "accounts"} you carry $${Math.round(snapshot.totalBalance).toLocaleString()} against $${Math.round(snapshot.totalCreditLimit).toLocaleString()} of limit.`,
    category: "utilization",
    impact,
    timeframe: result.timeToReflect,
    timeframeDays: UTILIZATION_REPORTING_DAYS,
    difficulty: "medium",
    priority: "high",
    steps: [
      `Pay $${rounded.toLocaleString()} across your revolving balances`,
      "Pay before each statement closes — the closing balance is what reports",
      "Keep the accounts open; closing them removes the limit from the ratio",
    ],
    estimatedCost: `$${rounded.toLocaleString()} paydown`,
  };
}

/** Modelled points of an action, 0 when it carries no figure. */
const modelledImpact = (action: RepairAction): number => action.impact ?? 0;

const PHASES: ReadonlyArray<{ label: string; maxDays: number }> = [
  { label: "Phase 1: Immediate actions (0-30 days)", maxDays: 30 },
  { label: "Phase 2: Follow-through (30-60 days)", maxDays: 60 },
  { label: "Phase 3: Verification (60-90 days)", maxDays: 90 },
];

/**
 * Phases carry only the actions whose real timeframe falls inside them, and an
 * empty phase is omitted rather than filled. The score range runs from the
 * user's real current score to that score plus everything accumulated through
 * the end of the phase, clamped at the 850 ceiling.
 */
function buildTimeline(
  actions: RepairAction[],
  currentScore: number | null,
): TimelineEstimate[] {
  if (currentScore === null || actions.length === 0) return [];

  const timeline: TimelineEstimate[] = [];
  let cumulative = 0;
  let previousFloor = currentScore;

  for (const phase of PHASES) {
    const inPhase = actions.filter(
      (a) =>
        a.timeframeDays <= phase.maxDays &&
        a.timeframeDays > (timeline.length === 0 ? -1 : PHASES[timeline.length - 1].maxDays),
    );
    if (inPhase.length === 0) continue;

    cumulative += inPhase.reduce((sum, a) => sum + modelledImpact(a), 0);
    const ceiling = Math.min(SCORE_CEILING, currentScore + cumulative);

    timeline.push({
      phase: phase.label,
      duration: "30 days",
      actions: inPhase.map((a) => a.title),
      expectedScoreRange: { min: previousFloor, max: ceiling },
      milestones: inPhase.map((a) => `${a.title} — ${a.timeframe}`),
    });
    previousFloor = ceiling;
  }

  return timeline;
}

function buildStrategyOptimizations(
  actions: RepairAction[],
): StrategyOptimization[] {
  const disputes = actions.filter((a) => a.category === "dispute");
  const utilization = actions.filter((a) => a.category === "utilization");
  const options: StrategyOptimization[] = [];

  const totalImpact = (list: RepairAction[]) =>
    list.reduce((sum, a) => sum + modelledImpact(a), 0);
  const longest = (list: RepairAction[]) =>
    list.reduce((max, a) => Math.max(max, a.timeframeDays), 0);

  if (disputes.length > 0) {
    options.push({
      id: "strategy-dispute",
      strategy: "Dispute-led repair",
      description: `Challenge the ${disputes.length} disputable ${disputes.length === 1 ? "item" : "items"} on your report under the FCRA.`,
      pros: [
        "Costs nothing — the bureaus must investigate at their own expense",
        "The bureaus are on a statutory clock once a dispute is filed",
      ],
      cons: [
        "An accurate item that is verified will stay on the report",
        "Each dispute needs its own supporting documentation",
      ],
      bestFor: ["Reports carrying items you believe are inaccurate"],
      // FCRA 611(a)(5)(A): an item found inaccurate, incomplete or unverifiable
      // must be deleted or modified. What the bureaus find is not predicted.
      expectedOutcome: `The bureaus investigate each item within roughly ${longest(disputes)} days and must correct or delete what they cannot verify`,
    });
  }

  if (utilization.length > 0) {
    options.push({
      id: "strategy-utilization",
      strategy: "Utilization reduction",
      description: utilization[0].description,
      pros: [
        "Entirely within your control — no third party has to agree",
        "Reports at the next statement close rather than on a dispute clock",
      ],
      cons: [
        "Requires cash on hand",
        "Reverses if the balances climb back up",
      ],
      bestFor: ["Revolving balances sitting above 10% of their limits"],
      expectedOutcome: `Around ${totalImpact(utilization)} points once the lower balance reports, by Fynvita's utilization model`,
    });
  }

  if (disputes.length > 0 && utilization.length > 0) {
    options.push({
      id: "strategy-combined",
      strategy: "Combined",
      description:
        "Run the disputes and the paydown together; they move different score factors and do not interfere.",
      pros: ["Addresses payment history and utilization at the same time"],
      cons: ["Needs both the cash and the paperwork at once"],
      bestFor: ["Reports with both adverse items and high utilization"],
      expectedOutcome: `Around ${totalImpact(utilization)} modelled points from the paydown, plus whatever the bureaus correct, over roughly ${longest(actions)} days`,
    });
  }

  return options;
}

export function buildRepairStrategy(
  input: RepairStrategyInput,
  simulator: CreditScoreSimulator = new CreditScoreSimulator(),
): RepairStrategy {
  const { items, analysis, currentScore } = input;

  const byId = new Map(items.map((item) => [item.id, item]));
  const ordered = analysis.prioritizedItems
    .map((id) => analysis.strategies.find((s) => s.itemId === id))
    .filter((s): s is DisputeStrategy => Boolean(s));

  const disputeActions = ordered.map((strategy, rank) =>
    toDisputeAction(strategy, byId.get(strategy.itemId), rank),
  );

  const snapshot = summariseUtilization(items);
  const utilizationAction = snapshot
    ? toUtilizationAction(snapshot, items, currentScore, simulator)
    : null;

  // Disputes keep the analyzer's order; the paydown follows them. The old sort
  // by point impact ranked disputes by invented figures.
  const prioritizedActions = [
    ...disputeActions,
    ...(utilizationAction ? [utilizationAction] : []),
  ];

  const totalIncrease = prioritizedActions.reduce(
    (s, a) => s + modelledImpact(a),
    0,
  );
  const cappedIncrease =
    currentScore === null
      ? totalIncrease
      : Math.min(totalIncrease, SCORE_CEILING - currentScore);

  const impactPredictions: ImpactPrediction[] =
    currentScore === null
      ? []
      : prioritizedActions.flatMap((action) =>
          action.impact === null
            ? []
            : [
                {
                  action: action.title,
                  currentScore,
                  predictedScore: Math.min(
                    SCORE_CEILING,
                    currentScore + action.impact,
                  ),
                  scoreIncrease: action.impact,
                  timeToImpact: action.timeframe,
                },
              ],
        );

  // Real per-item caveats from the analyzer, deduplicated. The old list was
  // four sentences about a collection agency and a Discover card that did not
  // exist for this or any other user.
  const riskFactors = Array.from(
    new Set(ordered.flatMap((s) => s.warnings)),
  );
  if (currentScore === null && prioritizedActions.length > 0) {
    riskFactors.push(
      "No credit score on file, so point projections are unavailable until one is recorded",
    );
  }

  const longestDays = prioritizedActions.reduce(
    (max, a) => Math.max(max, a.timeframeDays),
    0,
  );

  return {
    prioritizedActions,
    impactPredictions,
    timelineEstimates: buildTimeline(prioritizedActions, currentScore),
    successMetrics: {
      estimatedScoreIncrease: Math.max(0, cappedIncrease),
      estimatedTimeframe:
        longestDays > 0 ? `${longestDays} days` : "No actions identified",
      riskFactors,
    },
    strategyOptimizations: buildStrategyOptimizations(prioritizedActions),
    quickWins: prioritizedActions
      .filter((a) => a.timeframeDays <= 30)
      .map((a) =>
        a.impact === null
          ? `${a.title} — about ${a.timeframe}`
          : `${a.title} — around ${a.impact} modelled points in about ${a.timeframe}`,
      ),
  };
}

/** The shape returned when there is nothing to analyse or the read failed. */
export function emptyRepairStrategy(): RepairStrategy {
  return {
    prioritizedActions: [],
    impactPredictions: [],
    timelineEstimates: [],
    successMetrics: {
      estimatedScoreIncrease: 0,
      estimatedTimeframe: "No actions identified",
      riskFactors: [],
    },
    strategyOptimizations: [],
    quickWins: [],
  };
}
