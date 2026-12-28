/**
 * How trading screens write numbers.
 *
 * Two rules the screens used to break. A missing number reads "Not available",
 * never $0.00: a zero is a claim about someone's money. And a loss always
 * carries its minus sign: several screens formatted Math.abs() and added a
 * sign only for gains, so a $40 loss and a $40 gain differed by colour alone.
 */

export const NOT_AVAILABLE = "Not available";

export const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

interface FormatOptions {
  /** Write "+" in front of a gain. */
  signed?: boolean;
  digits?: number;
}

function withSign(value: number, text: string, isZero: boolean, signed?: boolean): string {
  if (isZero) return text;
  if (value < 0) return `-${text}`;
  return signed ? `+${text}` : text;
}

export function money(value: unknown, { signed, digits = 2 }: FormatOptions = {}): string {
  if (!isNumber(value)) return NOT_AVAILABLE;
  const amount = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return withSign(value, `$${amount}`, Number(Math.abs(value).toFixed(digits)) === 0, signed);
}

/** `value` is already a percentage: 5 means 5%. */
export function percent(value: unknown, { signed, digits = 2 }: FormatOptions = {}): string {
  if (!isNumber(value)) return NOT_AVAILABLE;
  const amount = Math.abs(value).toFixed(digits);
  return withSign(value, `${amount}%`, Number(amount) === 0, signed);
}

/** `value` is a fraction: 0.05 means 5%. */
export function percentOfRatio(value: unknown, options?: FormatOptions): string {
  return percent(isNumber(value) ? value * 100 : value, options);
}

export function decimal(value: unknown, digits = 2): string {
  return isNumber(value) ? value.toFixed(digits) : NOT_AVAILABLE;
}

export function quantity(value: unknown): string {
  return isNumber(value)
    ? value.toLocaleString("en-US", { maximumFractionDigits: 6 })
    : NOT_AVAILABLE;
}

/** Ends the server's words with a full stop, so another sentence can follow. */
export function sentence(text: string): string {
  return /[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`;
}

function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "2026-03-01" is that day everywhere; read as an instant it is Feb 28 in the US. */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function day(value: unknown): string {
  const timeZone = typeof value === "string" && DATE_ONLY.test(value) ? "UTC" : undefined;
  return (
    parseDate(value)?.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone,
    }) ?? NOT_AVAILABLE
  );
}

export function dayAndTime(value: unknown): string {
  return (
    parseDate(value)?.toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }) ?? NOT_AVAILABLE
  );
}

/** "risk_narrative" and "daysActive" as a person would write them. */
export function plainWords(key: string): string {
  const words = key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
