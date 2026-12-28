/** Money and dates as the money screens print them. */

export function formatMoney(amount: number, digits = 2): string {
  const text = Math.abs(amount).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${amount < 0 ? "-" : ""}$${text}`;
}

/** Null for a missing or unreadable date, so no screen prints "Invalid Date". */
export function formatDay(value: string | null | undefined): string | null {
  if (!value) return null;
  // A plain date is a calendar day, not midnight UTC: read as UTC it prints as
  // the day before anywhere west of Greenwich.
  const day = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value;
  const date = new Date(day);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Turns a stored key such as "dining_out" into "Dining out". */
export function formatLabel(key: string): string {
  const words = key.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Reads a typed amount; null unless it is a number above zero. */
export function parseAmount(text: string): number | null {
  const amount = Number(text.replace(/[$,\s]/g, ""));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}
