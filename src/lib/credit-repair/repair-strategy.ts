/**
 * Builds the credit-repair plan shown on `/credit-repair` from the caller's own
 * accounts.
 *
 * WHAT IS DERIVED, AND FROM WHAT
 *
 * - Dispute actions are the account rows reported as negative, with what to
 *   compare on each one.
 * - The utilization action is arithmetic on real balances and limits.
 *
 * WHAT IS DELIBERATELY ABSENT
 *
 * - A reason to dispute. "This account does not belong to me" is a claim only
 *   the reader can make, so the plan asks and never asserts.
 * - Any number of points, any success percentage and any projected score. The
 *   analyzer and the score simulator both produce them, but they are constants
 *   keyed on item type, not measurements. Attached to credit-repair advice they
 *   read as a promised result, which the Credit Repair Organizations Act
 *   forbids (15 U.S.C. 1679b(a)(3)).
 * - Negotiation, goodwill and authorized-user actions. Each turns on somebody
 *   else's decision that nothing in this system can predict.
 */

import type { CreditReportItem } from "./ai-dispute-analyzer";
import { describeItem } from "./credit-account-items";
import { questionsFor } from "./items-to-check";

export type RepairPriority = "critical" | "high";

export interface RepairAction {
  id: string;
  title: string;
  description: string;
  category: "dispute" | "utilization";
  /** How long the step takes to run its course, not when a score will move. */
  timeframe: string;
  priority: RepairPriority;
  steps: string[];
  cost: string;
}

export interface StrategyOption {
  id: string;
  strategy: string;
  description: string;
  pros: string[];
  cons: string[];
  bestFor: string[];
}

export interface RepairStrategy {
  prioritizedActions: RepairAction[];
  strategyOptimizations: StrategyOption[];
}

export interface UtilizationSnapshot {
  totalBalance: number;
  totalCreditLimit: number;
  utilizationPercentage: number;
  revolvingAccounts: number;
}

/** The utilization the paydown figure is worked out against. */
const TARGET_UTILIZATION = 0.1;

const PRIORITY_ORDER: Record<RepairPriority, number> = {
  critical: 0,
  high: 1,
};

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

/** A collection or charge-off is worse than a late payment. */
const isMostSevere = (item: CreditReportItem): boolean =>
  item.status === "collection" || item.status === "charged_off";

function toDisputeAction(item: CreditReportItem): RepairAction {
  return {
    id: item.id,
    title: `Review ${describeItem(item)}, and dispute it if it is wrong`,
    description:
      "Compare it with your own records. If something is wrong, include a copy of whatever shows it.",
    category: "dispute",
    timeframe: "Bureaus usually have 30 days to investigate",
    priority: isMostSevere(item) ? "critical" : "high",
    steps: questionsFor(item),
    // A statement of law, not a quoted price: 15 U.S.C. 1681i(a)(1)(A).
    cost: "Free. Bureaus must investigate disputes at no charge",
  };
}

function toUtilizationAction(
  snapshot: UtilizationSnapshot,
): RepairAction | null {
  const target = snapshot.totalCreditLimit * TARGET_UTILIZATION;
  const paydown = Math.round(snapshot.totalBalance - target);
  if (paydown <= 0) return null;

  const amount = `$${paydown.toLocaleString("en-US")}`;
  const balance = `$${Math.round(snapshot.totalBalance).toLocaleString("en-US")}`;
  const limit = `$${Math.round(snapshot.totalCreditLimit).toLocaleString("en-US")}`;
  const accounts = snapshot.revolvingAccounts === 1 ? "account" : "accounts";
  return {
    id: "utilization-paydown",
    title: `Bring card utilization down from ${snapshot.utilizationPercentage.toFixed(0)}% to ${TARGET_UTILIZATION * 100}%`,
    description: `Across ${snapshot.revolvingAccounts} revolving ${accounts} you carry ${balance} against ${limit} of limit.`,
    category: "utilization",
    timeframe: "Shows once each card reports its next statement",
    priority: "high",
    steps: [
      `Pay ${amount} across your revolving balances`,
      "Pay before each statement closes, because the closing balance is what usually reports",
      "Keep the accounts open. Closing one removes its limit from the ratio",
    ],
    cost: `${amount} toward balances you already owe`,
  };
}

function buildStrategyOptions(actions: RepairAction[]): StrategyOption[] {
  const disputes = actions.filter((a) => a.category === "dispute");
  const utilization = actions.find((a) => a.category === "utilization");
  const options: StrategyOption[] = [];

  if (disputes.length > 0) {
    options.push({
      id: "strategy-dispute",
      strategy: "Start with disputes",
      description: `Check ${disputes.length === 1 ? "the item" : `the ${disputes.length} items`} listed above and dispute anything that is inaccurate.`,
      pros: [
        "Costs nothing",
        "The bureau has a legal deadline once it receives a dispute",
      ],
      cons: [
        "An accurate item that is verified will stay on the report",
        "Each dispute needs its own supporting documents",
      ],
      bestFor: ["Reports with items you believe are inaccurate"],
    });
  }

  if (utilization) {
    options.push({
      id: "strategy-utilization",
      strategy: "Start with card balances",
      description: utilization.description,
      pros: ["Within your control. No third party has to agree"],
      cons: ["Needs cash on hand", "Reverses if the balances climb back up"],
      bestFor: ["Card balances above 10% of their limits"],
    });
  }

  if (disputes.length > 0 && utilization) {
    options.push({
      id: "strategy-combined",
      strategy: "Do both together",
      description:
        "Disputes and paydowns touch different parts of your report, so one does not hold up the other.",
      pros: ["Works on report accuracy and utilization at the same time"],
      cons: ["Needs both the cash and the paperwork at once"],
      bestFor: ["Reports with both negative items and high card balances"],
    });
  }

  return options;
}

export function buildRepairStrategy(items: CreditReportItem[]): RepairStrategy {
  const snapshot = summariseUtilization(items);
  const utilization = snapshot ? toUtilizationAction(snapshot) : null;

  const prioritizedActions = [
    ...items.filter((item) => item.isNegative).map(toDisputeAction),
    ...(utilization ? [utilization] : []),
  ].sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);

  return {
    prioritizedActions,
    strategyOptimizations: buildStrategyOptions(prioritizedActions),
  };
}

/** The shape returned when there is nothing to analyse. */
export function emptyRepairStrategy(): RepairStrategy {
  return {
    prioritizedActions: [],
    strategyOptimizations: [],
  };
}
