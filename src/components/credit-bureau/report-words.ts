import type { Bureau } from "@/types/credit-bureau";

export const BUREAU_NAMES: Record<Bureau, string> = {
  experian: "Experian",
  equifax: "Equifax",
  transunion: "TransUnion",
};

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** Report dates are calendar dates; UTC keeps them from slipping a day. */
export function reportDate(value: string | null): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "Not reported";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export const reportAmount = (value: number | null): string =>
  value === null ? "Not reported" : USD.format(value);

/** "charged_off" -> "Charged off". */
export function sentence(value: string): string {
  const words = value.replace(/[_-]+/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
