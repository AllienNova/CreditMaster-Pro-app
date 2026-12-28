/**
 * When federal estimated tax is due for a tax year.
 *
 * The dates are April 15, June 15, September 15 and January 15. One that falls
 * on a weekend or legal holiday moves to the next business day (IRC section
 * 7503). The results match "Payment Due Dates" in Form 1040-ES for 2024, 2025
 * and 2026 (irs.gov, read 2026-12-27). Washington DC's Emancipation Day can
 * also move the April date, but does not in any supported year.
 */

export interface EstimatedTaxDueDate {
  quarter: 1 | 2 | 3 | 4;
  /** YYYY-MM-DD */
  date: string;
  incomePeriod: string;
}

const SATURDAY = 6;
const SUNDAY = 0;
const MONDAY = 1;

/** Martin Luther King Jr. Day is the third Monday of January. */
function isMartinLutherKingDay(day: Date): boolean {
  const date = day.getUTCDate();
  return (
    day.getUTCMonth() === 0 &&
    day.getUTCDay() === MONDAY &&
    date >= 15 &&
    date <= 21
  );
}

function nextBusinessDay(year: number, month: number, date: number): string {
  const day = new Date(Date.UTC(year, month, date));
  while (
    day.getUTCDay() === SATURDAY ||
    day.getUTCDay() === SUNDAY ||
    isMartinLutherKingDay(day)
  ) {
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return day.toISOString().slice(0, 10);
}

export function getEstimatedTaxDueDates(
  taxYear: number,
): EstimatedTaxDueDate[] {
  return [
    {
      quarter: 1,
      date: nextBusinessDay(taxYear, 3, 15),
      incomePeriod: "January 1 to March 31",
    },
    {
      quarter: 2,
      date: nextBusinessDay(taxYear, 5, 15),
      incomePeriod: "April 1 to May 31",
    },
    {
      quarter: 3,
      date: nextBusinessDay(taxYear, 8, 15),
      incomePeriod: "June 1 to August 31",
    },
    {
      quarter: 4,
      date: nextBusinessDay(taxYear + 1, 0, 15),
      incomePeriod: "September 1 to December 31",
    },
  ];
}
