/**
 * The underpayment penalty worksheet in the Instructions for Form 2210 (Part
 * III, Section B; 2024 and 2025 editions, irs.gov, read 2026-12-27).
 *
 * Each of the four installments is charged from its due date to April 15 of the
 * next year, at the rate in force in each period.
 */

import { getUnderpaymentRate } from "./federal-tax-figures";

const MS_PER_DAY = 86_400_000;

interface RatePeriod {
  start: number;
  end: number;
  /** The calendar quarter whose published rate applies. */
  rateYear: number;
  rateQuarter: 1 | 2 | 3 | 4;
}

const day = (year: number, month: number, date: number) =>
  Date.UTC(year, month - 1, date);

/**
 * The four rate periods. The last runs to April 15 at the first quarter's rate
 * (IRC section 6621(b)(2)(B)).
 */
function getRatePeriods(taxYear: number): RatePeriod[] {
  const next = taxYear + 1;
  return [
    {
      start: day(taxYear, 4, 15),
      end: day(taxYear, 6, 30),
      rateYear: taxYear,
      rateQuarter: 2,
    },
    {
      start: day(taxYear, 6, 30),
      end: day(taxYear, 9, 30),
      rateYear: taxYear,
      rateQuarter: 3,
    },
    {
      start: day(taxYear, 9, 30),
      end: day(taxYear, 12, 31),
      rateYear: taxYear,
      rateQuarter: 4,
    },
    {
      start: day(taxYear, 12, 31),
      end: day(next, 4, 15),
      rateYear: next,
      rateQuarter: 1,
    },
  ];
}

const daysInYear = (year: number) =>
  (day(year + 1, 1, 1) - day(year, 1, 1)) / MS_PER_DAY;

export interface InstallmentPenalty {
  penalty: number;
  /** Annual rate in each of the four periods, in date order. */
  rates: number[];
}

/**
 * Penalty when every installment is short by the same amount and stays unpaid
 * until April 15.
 *
 * @param flatRate Replaces the published rates.
 * @throws TaxFigureUnavailableError when a needed rate is not published
 */
export function calculateInstallmentPenalty(
  taxYear: number,
  shortfallPerInstallment: number,
  flatRate?: number,
): InstallmentPenalty {
  // The worksheet counts from these dates even when one falls on a weekend.
  const dueDates = [
    day(taxYear, 4, 15),
    day(taxYear, 6, 15),
    day(taxYear, 9, 15),
    day(taxYear + 1, 1, 15),
  ];
  const periods = getRatePeriods(taxYear);
  const rates = periods.map(
    ({ rateYear, rateQuarter }) =>
      flatRate ?? getUnderpaymentRate(rateYear, rateQuarter, taxYear),
  );
  const penalty = periods.reduce((total, period, index) => {
    const daysLate = dueDates.reduce(
      (sum, due) =>
        sum +
        Math.max(0, period.end - Math.max(period.start, due)) / MS_PER_DAY,
      0,
    );
    return (
      total +
      (shortfallPerInstallment * daysLate * rates[index]) /
        daysInYear(period.rateYear)
    );
  }, 0);
  return { penalty, rates };
}
