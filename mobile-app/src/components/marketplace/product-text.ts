/**
 * Words for a marketplace product. Same rules as the web app's
 * src/lib/marketplace/product-features.ts: a feature the seller does not
 * mention is unknown, not absent, and a `false` is never listed as included.
 */
import { formatMoney } from "./loan-math";

const CADENCE: Record<string, string> = {
  monthly: " a month",
  yearly: " a year",
  one_time: ", paid once",
};

export function priceText(price: number, priceType: string): string {
  return `${formatMoney(price)}${CADENCE[priceType] ?? ""}`;
}

function humanize(key: string): string {
  const spaced = key.replace(/[_-]+/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function describe(key: string, value: unknown): string | null {
  if (typeof value === "boolean") return value ? humanize(key) : null;
  if (typeof value === "number" || typeof value === "string") {
    const words = String(value).trim();
    return words ? `${humanize(key)}: ${words}` : null;
  }
  if (Array.isArray(value)) {
    const items = value.filter((item) => item != null && item !== "");
    return items.length ? `${humanize(key)}: ${items.join(", ")}` : null;
  }
  return null;
}

/** Every feature the seller declares, in the order it was declared. */
export function featureLines(features: Record<string, unknown>): string[] {
  return Object.entries(features)
    .map(([key, value]) => describe(key, value))
    .filter((line): line is string => line !== null);
}
