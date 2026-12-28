/** Arithmetic and formatting for the coach screens. Pure, so it can be tested. */

/** The server stops simulating after 30 years, so a longer plan never finished. */
const SIMULATION_LIMIT_MONTHS = 360;
export const MILESTONES = [25, 50, 75, 100] as const;

export function formatDollars(amount: number): string {
  return amount.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/** "debt_payments" becomes "Debt payments". */
export function formatCategory(category: string): string {
  const words = category.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A stored date as a calendar date, or null when there is none to show. */
export function formatDay(iso: string | undefined): string | null {
  const day = iso?.slice(0, 10);
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      });
}

/** What was typed as a positive dollar amount, or null. */
export function parseDollars(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!/^\d*\.?\d{0,2}$/.test(cleaned)) return null;
  const amount = Number.parseFloat(cleaned);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/** 0 to 100, rounded down so that 100 always means reached. */
export function goalPercent(saved: number, target: number): number {
  if (!(target > 0)) return 0;
  return Math.min(100, Math.max(0, Math.floor((saved / target) * 100)));
}

export function monthsToReach(remaining: number, monthly: number): number {
  return Math.ceil(remaining / monthly);
}

export function formatMonths(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [
    years > 0 ? `${years} ${years === 1 ? "year" : "years"}` : "",
    rest > 0 ? `${rest} ${rest === 1 ? "month" : "months"}` : "",
  ].filter(Boolean);
  return parts.join(" and ") || "0 months";
}

/** The calendar month that is `months` from `from`, as "Mar 2031". */
export function monthFromNow(months: number, from = new Date()): string {
  return new Date(from.getFullYear(), from.getMonth() + months, 1)
    .toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

/** True when a month's interest is at least the whole minimum payment. */
export function interestOutrunsPayment(debt: {
  balance: number;
  interestRate: number;
  minimumPayment: number;
}): boolean {
  return (
    debt.balance > 0 &&
    debt.minimumPayment <= (debt.balance * debt.interestRate) / 100 / 12
  );
}

export interface PlanFigures {
  totalInterestPaid: number;
  totalMonths: number;
  interestSaved: number;
  monthsSaved: number;
}

export const planFinishes = (plan: PlanFigures): boolean =>
  plan.totalMonths > 0 && plan.totalMonths < SIMULATION_LIMIT_MONTHS;

/** Interest saved against minimum payments, when both sides really finish. */
export function describeSavings(plan: PlanFigures): string {
  if (!planFinishes(plan)) return "Not available. This plan does not finish.";
  if (plan.totalMonths + plan.monthsSaved >= SIMULATION_LIMIT_MONTHS) {
    return "Not available. Minimum payments alone take over 30 years.";
  }
  const months = Math.max(0, plan.monthsSaved);
  return `${formatDollars(Math.max(0, Math.round(plan.interestSaved)))}, ${months} ${months === 1 ? "month" : "months"} sooner than minimum payments`;
}
