/**
 * Maths for the calculators. Rates are yearly percents, and every figure comes
 * from the person using the calculator.
 */

export const formatMoney = (value: number): string =>
  `$${value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export function formatMonths(months: number): string {
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years === 0) return part(rest, "month");
  return rest === 0
    ? part(years, "year")
    : `${part(years, "year")} ${part(rest, "month")}`;
}

/** Level monthly payment that clears `principal` in `months`. */
export function monthlyPayment(
  principal: number,
  ratePercent: number,
  months: number,
): number {
  if (principal <= 0 || months <= 0) return 0;
  const rate = ratePercent / 100 / 12;
  if (rate === 0) return principal / months;
  return (principal * rate) / (1 - Math.pow(1 + rate, -months));
}

/** Longest payoff that is worth reporting: 100 years. */
const MAX_MONTHS = 1200;

export type PayOff =
  | { kind: "paid"; months: number; interest: number }
  /** The payment does not cover the first month's interest. */
  | { kind: "never" }
  /** It does shrink the balance, but takes more than 100 years. */
  | { kind: "too-long" };

export function payOff(
  balance: number,
  ratePercent: number,
  payment: number,
): PayOff {
  const rate = ratePercent / 100 / 12;
  if (balance <= 0) return { kind: "paid", months: 0, interest: 0 };
  if (payment <= balance * rate) return { kind: "never" };
  let remaining = balance;
  let interest = 0;
  for (let months = 1; months <= MAX_MONTHS; months += 1) {
    const charged = remaining * rate;
    interest += charged;
    remaining += charged - payment;
    // Under half a cent is floating point residue, not a further payment.
    if (remaining < 0.005) return { kind: "paid", months, interest };
  }
  return { kind: "too-long" };
}

/** Null when nothing is being set aside. Interest on savings is ignored. */
export function monthsToSave(
  goal: number,
  saved: number,
  perMonth: number,
): number | null {
  if (saved >= goal) return 0;
  return perMonth > 0 ? Math.ceil((goal - saved) / perMonth) : null;
}

export interface FieldRule {
  label: string;
  /** Smallest allowed value. Zero is allowed unless `above` is set. */
  above?: number;
  max?: number;
  whole?: boolean;
}

export type Parsed =
  | { value: number; error?: undefined }
  | { value: null; error: string | null };

/**
 * Reads what somebody typed. An empty box is not a mistake, so it carries no
 * error, and nothing is worked out until every box has a usable number.
 */
export function parseEntry(raw: string, rule: FieldRule): Parsed {
  const cleaned = raw.replace(/[$,%\s]/g, "");
  if (cleaned === "") return { value: null, error: null };
  if (!/^(\d+\.?\d*|\.\d+)$/.test(cleaned)) {
    return { value: null, error: `${rule.label} must be a number.` };
  }
  const value = Number(cleaned);
  if (rule.above !== undefined && value <= rule.above) {
    return {
      value: null,
      error: `${rule.label} must be more than ${rule.above}.`,
    };
  }
  if (rule.max !== undefined && value > rule.max) {
    return {
      value: null,
      error: `${rule.label} must be ${rule.max.toLocaleString("en-US")} or less.`,
    };
  }
  if (rule.whole && !Number.isInteger(value)) {
    return { value: null, error: `${rule.label} must be a whole number.` };
  }
  return { value };
}
