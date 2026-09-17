/**
 * Bill analysis computed from a user's own recurring bills.
 *
 * ## What the route this replaces was telling people
 *
 * `/api/financial/bills/optimizations` read nothing and returned a fixed
 * object to every user. It was not a harmless placeholder: it told people to
 * phone their ISP and "mention competitor pricing from Spectrum ($59.99/mo)",
 * asserted "you've been a customer for 2+ years", put an 85% success
 * probability on the call, and advised cancelling a streaming service on a
 * "usageScore" of 25 and a "lastUsed: 45 days ago" that no telemetry in this
 * system produces. A user who acted on it would quote a price that may not
 * exist to a retention agent, and cancel a subscription based on usage data
 * nobody measured.
 *
 * ## What is actually derivable
 *
 * `recurring_bills` records amount, frequency, due day, provider, category,
 * the last amount paid and a rolling average. From those, arithmetic gives:
 * what a bill costs per month, which days of the month bills cluster on, and
 * which bills are being charged more than their own average. All three are
 * facts about the user's data.
 *
 * `bill_negotiation_outcomes` records real attempts — `success`,
 * `savings_achieved`, the rate before and after. A success rate computed from
 * those is the user's own history. A success rate with no attempts behind it
 * is null, not 0% and not 85%.
 *
 * ## What is deliberately absent
 *
 * **Estimated savings and success probability.** Both need market rates for a
 * given provider in a given area, which this system does not have and does
 * not buy. **Usage scores and keep/cancel advice.** There is no usage
 * telemetry; the nearest real signal is "when was this last charged", which is
 * a different claim and is reported as itself. **Negotiation scripts quoting a
 * competitor's price.** Inventing a rival's advertised rate and handing it to
 * a user as a bargaining line is the worst thing on this screen.
 */

export type BillFrequency =
  | "weekly"
  | "biweekly"
  | "monthly"
  | "quarterly"
  | "annually";

/** Charges per month, for normalising a bill to a monthly figure. */
const PER_MONTH: Record<BillFrequency, number> = {
  weekly: 4.348,
  biweekly: 2.174,
  monthly: 1,
  quarterly: 1 / 3,
  annually: 1 / 12,
};

/**
 * A bill has to be charged this much more than its own average before it is
 * called an increase — below this, ordinary variation in a metered bill would
 * fill the list every month and the real jumps would be lost in it.
 */
export const INCREASE_MIN_PERCENT = 5;
export const INCREASE_MIN_AMOUNT = 1;

export interface RecurringBillInput {
  id: string;
  name: string;
  category?: string | null;
  amount: number;
  frequency?: string | null;
  dueDay?: number | null;
  lastPaidAmount?: number | null;
  averageAmount?: number | null;
  isVariable?: boolean | null;
  provider?: string | null;
  status?: string | null;
}

export interface NegotiationOutcomeInput {
  success?: boolean | null;
  savingsAchieved?: number | null;
  previousMonthlyRate?: number | null;
  newMonthlyRate?: number | null;
}

export interface BillMonthly {
  id: string;
  name: string;
  category: string;
  provider: string | null;
  /** The amount as recorded, at its own frequency. */
  amount: number;
  frequency: BillFrequency | null;
  /** Null when the frequency is unreadable, so it cannot be silently summed. */
  monthlyAmount: number | null;
  dueDay: number | null;
  isVariable: boolean;
}

export interface CategoryTotal {
  category: string;
  monthlyAmount: number;
  billCount: number;
}

export interface DueDateCluster {
  dayOfMonth: number;
  billCount: number;
  monthlyAmount: number;
  billNames: string[];
}

export interface AmountIncrease {
  id: string;
  name: string;
  averageAmount: number;
  lastPaidAmount: number;
  increase: number;
  increasePercent: number;
}

export interface NegotiationRecord {
  attempts: number;
  successes: number;
  /** Null when nothing has been attempted. Never 0% for "never tried". */
  successRate: number | null;
  totalMonthlySaved: number;
}

export interface BillOptimizationAnalysis {
  bills: BillMonthly[];
  monthlyTotal: number;
  byCategory: CategoryTotal[];
  dueDateClusters: DueDateCluster[];
  amountIncreases: AmountIncrease[];
  variableBills: BillMonthly[];
  /** Null when the user has never recorded a negotiation. */
  negotiation: NegotiationRecord | null;
  /** Bills excluded from every total because their frequency was unreadable. */
  unreadableFrequencyCount: number;
  /**
   * Bills dropped entirely because their amount was not a usable number.
   * `recurring_bills.amount` is `NOT NULL`, so this is defensive — but a NaN
   * reaching `BillMonthly.amount` would serialise as JSON `null` against a
   * field the interface declares as `number`, and a consumer doing arithmetic
   * on it would get silent nonsense.
   */
  unusableAmountCount: number;
}

const round = (n: number, dp = 2) => {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
};

export function normaliseBillFrequency(
  value: string | null | undefined,
): BillFrequency | null {
  const v = (value ?? "").trim().toLowerCase();
  return v in PER_MONTH ? (v as BillFrequency) : null;
}

/**
 * A bill's cost per month.
 *
 * Null — not 0 — when the frequency cannot be read, so an unreadable bill is
 * excluded from a total rather than counted as free.
 */
export function monthlyAmountOf(bill: RecurringBillInput): number | null {
  const frequency = normaliseBillFrequency(bill.frequency);
  if (!frequency) return null;
  if (!Number.isFinite(bill.amount)) return null;
  return round(bill.amount * PER_MONTH[frequency]);
}

function toMonthly(bill: RecurringBillInput): BillMonthly {
  return {
    id: bill.id,
    name: bill.name,
    category: (bill.category ?? "uncategorised").trim() || "uncategorised",
    provider: bill.provider ?? null,
    amount: round(bill.amount),
    frequency: normaliseBillFrequency(bill.frequency),
    monthlyAmount: monthlyAmountOf(bill),
    dueDay: typeof bill.dueDay === "number" ? bill.dueDay : null,
    isVariable: bill.isVariable === true,
  };
}

/**
 * Days of the month carrying more than one bill.
 *
 * This is the honest version of the old "move your credit card to the 15th to
 * align with your paycheck" advice: nothing here knows when the user is paid,
 * but where their own bills bunch up is arithmetic on their own due days.
 */
export function dueDateClusters(bills: readonly BillMonthly[]): DueDateCluster[] {
  const byDay = new Map<number, BillMonthly[]>();
  for (const bill of bills) {
    if (bill.dueDay === null) continue;
    // A bill whose frequency could not be read has no monthly cost to add, so
    // including it would report a day as "3 bills, $0" — a concentration
    // claim contradicted by its own total.
    if (bill.monthlyAmount === null) continue;
    const list = byDay.get(bill.dueDay);
    if (list) list.push(bill);
    else byDay.set(bill.dueDay, [bill]);
  }

  return [...byDay.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([dayOfMonth, list]) => ({
      dayOfMonth,
      billCount: list.length,
      monthlyAmount: round(list.reduce((sum, b) => sum + (b.monthlyAmount ?? 0), 0)),
      billNames: list.map((b) => b.name),
    }))
    .sort((a, b) => b.monthlyAmount - a.monthlyAmount);
}

/** Bills whose last payment exceeded their own rolling average. */
export function amountIncreases(
  bills: readonly RecurringBillInput[],
): AmountIncrease[] {
  const found: AmountIncrease[] = [];
  for (const bill of bills) {
    const average = bill.averageAmount;
    const last = bill.lastPaidAmount;
    if (typeof average !== "number" || typeof last !== "number") continue;
    if (!Number.isFinite(average) || !Number.isFinite(last) || average <= 0) continue;

    const increase = last - average;
    if (increase < INCREASE_MIN_AMOUNT) continue;
    const increasePercent = round((increase / average) * 100, 1);
    if (increasePercent < INCREASE_MIN_PERCENT) continue;

    found.push({
      id: bill.id,
      name: bill.name,
      averageAmount: round(average),
      lastPaidAmount: round(last),
      increase: round(increase),
      increasePercent,
    });
  }
  // Name breaks the tie so the order is stable between runs.
  return found.sort(
    (a, b) => b.increase - a.increase || a.name.localeCompare(b.name),
  );
}

/**
 * The user's own negotiation record.
 *
 * Returns null for "never attempted" rather than a 0% success rate, which
 * would read as "you tried and failed every time".
 */
export function summariseNegotiations(
  outcomes: readonly NegotiationOutcomeInput[],
): NegotiationRecord | null {
  if (outcomes.length === 0) return null;

  const successes = outcomes.filter((o) => o.success === true);
  const totalMonthlySaved = successes.reduce((sum, o) => {
    // Clamped on both paths. The two shapes describe the same thing, so a
    // stored `savingsAchieved` of -20 must not subtract from the total while
    // a rate that went up (handled below) cannot.
    if (typeof o.savingsAchieved === "number" && Number.isFinite(o.savingsAchieved)) {
      return sum + Math.max(0, o.savingsAchieved);
    }
    // Fall back to the rate difference when the saving was not recorded
    // directly; both figures come from the same row.
    const before = o.previousMonthlyRate;
    const after = o.newMonthlyRate;
    if (typeof before === "number" && typeof after === "number") {
      return sum + Math.max(0, before - after);
    }
    return sum;
  }, 0);

  return {
    attempts: outcomes.length,
    successes: successes.length,
    successRate: round((successes.length / outcomes.length) * 100, 1),
    totalMonthlySaved: round(totalMonthlySaved),
  };
}

export function analyseBills(
  rawBills: readonly RecurringBillInput[],
  outcomes: readonly NegotiationOutcomeInput[] = [],
): BillOptimizationAnalysis {
  // `recurring_bills.status` is `DEFAULT 'active'`, so a null status means a
  // row written before the column existed, not a draft. Treating it as active
  // keeps a real bill visible rather than silently hiding it.
  const active = rawBills.filter(
    (b) => (b.status ?? "active").trim().toLowerCase() === "active",
  );
  const usable = active.filter((b) => Number.isFinite(b.amount));
  const bills = usable.map(toMonthly);

  const monthlyTotal = round(
    bills.reduce((sum, b) => sum + (b.monthlyAmount ?? 0), 0),
  );

  const categories = new Map<string, { monthlyAmount: number; billCount: number }>();
  for (const bill of bills) {
    if (bill.monthlyAmount === null) continue;
    const entry = categories.get(bill.category) ?? {
      monthlyAmount: 0,
      billCount: 0,
    };
    entry.monthlyAmount += bill.monthlyAmount;
    entry.billCount += 1;
    categories.set(bill.category, entry);
  }

  return {
    bills,
    monthlyTotal,
    byCategory: [...categories.entries()]
      .map(([category, e]) => ({
        category,
        monthlyAmount: round(e.monthlyAmount),
        billCount: e.billCount,
      }))
      .sort((a, b) => b.monthlyAmount - a.monthlyAmount),
    dueDateClusters: dueDateClusters(bills),
    amountIncreases: amountIncreases(usable),
    variableBills: bills.filter((b) => b.isVariable),
    negotiation: summariseNegotiations(outcomes),
    unreadableFrequencyCount: bills.filter((b) => b.monthlyAmount === null).length,
    unusableAmountCount: active.length - usable.length,
  };
}
