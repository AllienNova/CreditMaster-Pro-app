/**
 * Credit factors computed from a user's real accounts.
 *
 * ## The framework is public; the numbers are the user's
 *
 * FICO publishes the weighting of its five factor categories — payment history
 * 35%, amounts owed 30%, length of history 15%, new credit 10%, credit mix
 * 10%. Using that published structure is fine. What is not fine, and what this
 * module exists to replace, is asserting a *value* inside it that nothing
 * measured: "currently at 42% utilization", "100% on-time for 24 months",
 * shown identically to every user by a route that read no data.
 *
 * Every figure here comes from `credit_accounts`: balances, limits, the
 * `payment_history` array, open dates, account types.
 *
 * ## What is deliberately absent
 *
 * **Score predictions.** The route this supports used to return "728 in 30
 * days, 87% confidence". A future FICO score cannot be computed from a
 * holdings snapshot — the model is proprietary, the inputs are incomplete, and
 * a confidence interval on an invented number is invention twice. There is no
 * `predictScore` here, and there should not be one.
 */

export interface CreditAccountInput {
  accountType?: string | null;
  balance?: number | null;
  creditLimit?: number | null;
  paymentStatus?: string | null;
  /** Period codes, newest first or oldest first — only the codes matter. */
  paymentHistory?: readonly string[] | string | null;
  openedDate?: string | Date | null;
  closedDate?: string | Date | null;
}

export type FactorImpact = "positive" | "neutral" | "negative";

export interface CreditFactor {
  factor: string;
  /** FICO's published weight for this category, as a percentage. */
  weight: number;
  currentImpact: FactorImpact;
  /** What was actually measured, stated plainly. Never a target or a guess. */
  description: string;
  recommendation: string | null;
  /** The measured value, so callers can render it without re-parsing prose. */
  measured: number | null;
  unit: "percent" | "years" | "count" | null;
}

export interface CreditFactorAnalysis {
  accountsAnalyzed: number;
  /** Revolving utilisation, 0-100, or null when no limits are known. */
  utilizationPercent: number | null;
  onTimePercent: number | null;
  oldestAccountYears: number | null;
  averageAccountYears: number | null;
  accountTypeCount: number;
  recentlyOpenedCount: number;
  factors: CreditFactor[];
  /** 0-100, weighted by the published FICO category weights. Not a FICO score. */
  healthScore: number;
  recommendedActions: string[];
}

const LATE_CODES = ["30", "60", "90", "120", "150", "180"];
const REVOLVING = new Set(["credit_card", "revolving", "line_of_credit", "heloc"]);

const round = (n: number, dp = 1) => {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
};

const toDate = (v: string | Date | null | undefined): Date | null => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

const yearsSince = (d: Date, now: Date) =>
  (now.getTime() - d.getTime()) / (365.25 * 24 * 60 * 60 * 1000);

/**
 * Splits a payment-history value into period codes.
 *
 * The column is jsonb and has been seen both as an array of codes and as a
 * concatenated string. A string is read in two-character periods, which is how
 * the codes are written ("CC30C" is current, current, 30-day late, current).
 */
export function toPeriods(raw: readonly string[] | string | null | undefined): string[] {
  if (Array.isArray(raw)) return raw.map((v) => String(v).trim()).filter(Boolean);
  if (typeof raw === "string" && raw.trim()) {
    return raw.trim().match(/\d{2,3}|[A-Za-z]/g) ?? [];
  }
  return [];
}

export function isLatePeriod(code: string): boolean {
  return LATE_CODES.includes(code.trim());
}

/** Revolving utilisation. Returns null rather than 0 when no limit is known. */
export function computeUtilization(accounts: readonly CreditAccountInput[]): number | null {
  const revolving = accounts.filter(
    (a) =>
      REVOLVING.has((a.accountType ?? "").trim().toLowerCase()) &&
      typeof a.creditLimit === "number" &&
      a.creditLimit > 0,
  );
  if (revolving.length === 0) return null;
  const limit = revolving.reduce((s, a) => s + (a.creditLimit ?? 0), 0);
  if (limit <= 0) return null;
  const balance = revolving.reduce((s, a) => s + Math.max(0, a.balance ?? 0), 0);
  return round((balance / limit) * 100);
}

/** Share of reported periods that were not late. Null when nothing is reported. */
export function computeOnTime(accounts: readonly CreditAccountInput[]): number | null {
  const periods = accounts.flatMap((a) => toPeriods(a.paymentHistory));
  if (periods.length === 0) return null;
  const late = periods.filter(isLatePeriod).length;
  return round(((periods.length - late) / periods.length) * 100);
}

function impactOf(value: number | null, good: number, bad: number, higherIsBetter: boolean): FactorImpact {
  if (value === null) return "neutral";
  if (higherIsBetter) {
    if (value >= good) return "positive";
    return value <= bad ? "negative" : "neutral";
  }
  if (value <= good) return "positive";
  return value >= bad ? "negative" : "neutral";
}

export function analyseCreditFactors(
  accounts: readonly CreditAccountInput[],
  now: Date = new Date(),
): CreditFactorAnalysis {
  const open = accounts.filter((a) => !toDate(a.closedDate));
  const utilizationPercent = computeUtilization(accounts);
  const onTimePercent = computeOnTime(accounts);

  const ages = accounts
    .map((a) => toDate(a.openedDate))
    .filter((d): d is Date => d !== null)
    .map((d) => yearsSince(d, now));
  const oldestAccountYears = ages.length ? round(Math.max(...ages), 1) : null;
  const averageAccountYears = ages.length
    ? round(ages.reduce((s, y) => s + y, 0) / ages.length, 1)
    : null;

  const accountTypeCount = new Set(
    accounts.map((a) => (a.accountType ?? "").trim().toLowerCase()).filter(Boolean),
  ).size;
  const recentlyOpenedCount = ages.filter((y) => y < 1).length;

  const factors: CreditFactor[] = [
    {
      factor: "Payment history",
      weight: 35,
      currentImpact: impactOf(onTimePercent, 100, 95, true),
      description:
        onTimePercent === null
          ? "No payment history is reported on these accounts."
          : `${onTimePercent}% of reported payment periods were on time.`,
      recommendation:
        onTimePercent !== null && onTimePercent < 100
          ? "Bringing every account current is the single largest factor available to you."
          : null,
      measured: onTimePercent,
      unit: onTimePercent === null ? null : "percent",
    },
    {
      factor: "Amounts owed",
      weight: 30,
      // 30% is the published line, so there is no neutral band above it: the
      // rating and the recommendation have to agree, or the screen tells the
      // user to fix something it simultaneously rates as fine.
      currentImpact:
        utilizationPercent === null
          ? "neutral"
          : utilizationPercent <= 30
            ? "positive"
            : "negative",
      description:
        utilizationPercent === null
          ? "No revolving account with a known credit limit, so utilisation cannot be measured."
          : `Revolving utilisation is ${utilizationPercent}% of the total limit.`,
      recommendation:
        utilizationPercent !== null && utilizationPercent > 30
          ? "Utilisation above 30% weighs against the score; paying balances down below that line is the usual next step."
          : null,
      measured: utilizationPercent,
      unit: utilizationPercent === null ? null : "percent",
    },
    {
      factor: "Length of credit history",
      weight: 15,
      currentImpact: impactOf(oldestAccountYears, 7, 2, true),
      description:
        oldestAccountYears === null
          ? "No account open date is recorded."
          : `Oldest account is ${oldestAccountYears} years old; the average is ${averageAccountYears} years.`,
      recommendation:
        oldestAccountYears !== null && oldestAccountYears < 7
          ? "This factor improves with time. Closing the oldest account would shorten it."
          : null,
      measured: oldestAccountYears,
      unit: oldestAccountYears === null ? null : "years",
    },
    {
      factor: "Credit mix",
      weight: 10,
      currentImpact: impactOf(accountTypeCount, 3, 1, true),
      description: `${accountTypeCount} distinct account type${accountTypeCount === 1 ? "" : "s"} across ${open.length} open account${open.length === 1 ? "" : "s"}.`,
      recommendation: null,
      measured: accountTypeCount,
      unit: "count",
    },
    {
      factor: "New credit",
      weight: 10,
      currentImpact: recentlyOpenedCount >= 3 ? "negative" : recentlyOpenedCount === 0 ? "positive" : "neutral",
      description: `${recentlyOpenedCount} account${recentlyOpenedCount === 1 ? "" : "s"} opened in the last 12 months.`,
      recommendation:
        recentlyOpenedCount >= 3
          ? "Several recent openings weigh on this factor; it recovers as they age."
          : null,
      measured: recentlyOpenedCount,
      unit: "count",
    },
  ];

  // Weighted across only the factors that could actually be measured, so an
  // unmeasurable factor neither helps nor penalises.
  const scored = factors.filter((f) => f.currentImpact !== "neutral" || f.measured !== null);
  const totalWeight = scored.reduce((s, f) => s + f.weight, 0);
  const earned = scored.reduce((s, f) => {
    const share = f.currentImpact === "positive" ? 1 : f.currentImpact === "neutral" ? 0.5 : 0;
    return s + f.weight * share;
  }, 0);
  const healthScore = totalWeight > 0 ? Math.round((earned / totalWeight) * 100) : 0;

  const recommendedActions = factors
    .filter((f) => f.recommendation)
    .sort((a, b) => b.weight - a.weight)
    .map((f) => f.recommendation as string);

  return {
    accountsAnalyzed: accounts.length,
    utilizationPercent,
    onTimePercent,
    oldestAccountYears,
    averageAccountYears,
    accountTypeCount,
    recentlyOpenedCount,
    factors,
    healthScore,
    recommendedActions,
  };
}
