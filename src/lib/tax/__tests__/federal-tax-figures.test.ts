/**
 * The figures table, checked against amounts the IRS printed separately.
 *
 * Each rate table in the yearly revenue procedure states the tax owed at every
 * bracket top. Those printed totals are the expected values here, so a wrong
 * threshold cannot agree with itself.
 */

import { getEstimatedTaxDueDates } from "@/lib/tax/estimated-tax-due-dates";
import {
  getBusinessMileageRateCents,
  getFederalTaxFigures,
  isSupportedTaxYear,
  limitStateAndLocalTax,
  SUPPORTED_FEDERAL_TAX_YEARS,
  TaxFigureUnavailableError,
  toFederalFilingKey,
  UnsupportedTaxYearError,
  type FederalFilingKey,
  type TaxBracket,
} from "@/lib/tax/federal-tax-figures";
import { TaxBracketCalculator } from "@/lib/tax/services/TaxBracketCalculator";
import { profileFromEnteredFigures } from "@/lib/tax/entered-figures";
import { FilingStatus } from "@/lib/tax/types/tax-profile.types";

/** [taxable income at the bracket top, tax the IRS prints for it] */
type PrintedRow = [top: number, tax: number];

/** Rev. Proc. 2023-34, 2024-40, 2025-32 and 2026-35, Tax Rate Tables 1 to 4. */
const PRINTED: Record<number, Record<FederalFilingKey, PrintedRow[]>> = {
  2024: {
    married_filing_jointly: [
      [23200, 2320],
      [94300, 10852],
      [201050, 34337],
      [383900, 78221],
      [487450, 111357],
      [731200, 196669.5],
    ],
    head_of_household: [
      [16550, 1655],
      [63100, 7241],
      [100500, 15469],
      [191950, 37417],
      [243700, 53977],
      [609350, 181954.5],
    ],
    single: [
      [11600, 1160],
      [47150, 5426],
      [100525, 17168.5],
      [191950, 39110.5],
      [243725, 55678.5],
      [609350, 183647.25],
    ],
    married_filing_separately: [
      [11600, 1160],
      [47150, 5426],
      [100525, 17168.5],
      [191950, 39110.5],
      [243725, 55678.5],
      [365600, 98334.75],
    ],
  },
  2025: {
    married_filing_jointly: [
      [23850, 2385],
      [96950, 11157],
      [206700, 35302],
      [394600, 80398],
      [501050, 114462],
      [751600, 202154.5],
    ],
    head_of_household: [
      [17000, 1700],
      [64850, 7442],
      [103350, 15912],
      [197300, 38460],
      [250500, 55484],
      [626350, 187031.5],
    ],
    single: [
      [11925, 1192.5],
      [48475, 5578.5],
      [103350, 17651],
      [197300, 40199],
      [250525, 57231],
      [626350, 188769.75],
    ],
    married_filing_separately: [
      [11925, 1192.5],
      [48475, 5578.5],
      [103350, 17651],
      [197300, 40199],
      [250525, 57231],
      [375800, 101077.25],
    ],
  },
  2026: {
    married_filing_jointly: [
      [24800, 2480],
      [100800, 11600],
      [211400, 35932],
      [403550, 82048],
      [512450, 116896],
      [768700, 206583.5],
    ],
    head_of_household: [
      [17700, 1770],
      [67450, 7740],
      [105700, 16155],
      [201750, 39207],
      [256200, 56631],
      [640600, 191171],
    ],
    single: [
      [12400, 1240],
      [50400, 5800],
      [105700, 17966],
      [201775, 41024],
      [256225, 58448],
      [640600, 192979.25],
    ],
    married_filing_separately: [
      [12400, 1240],
      [50400, 5800],
      [105700, 17966],
      [201775, 41024],
      [256225, 58448],
      [384350, 103291.75],
    ],
  },
};

/** Taxes only, no bracket tops: the tops are derived from the table itself. */
const PRINTED_2027: Record<FederalFilingKey, number[]> = {
  married_filing_jointly: [2560, 11974, 37098, 84714, 120698, 213290.5],
  head_of_household: [1825, 7993, 16672, 40480, 58480, 197360],
  single: [1280, 5987, 18549, 42357, 60349, 199237.75],
  married_filing_separately: [1280, 5987, 18549, 42357, 60349, 106645.25],
};

const TOP_RATE = 0.37;

function taxOn(income: number, brackets: TaxBracket[]): number {
  return brackets.reduce(
    (tax, { min, max, rate }) =>
      tax + Math.max(0, Math.min(income, max) - min) * rate,
    0,
  );
}

const cases = Object.entries(PRINTED).flatMap(([year, statuses]) =>
  Object.entries(statuses).map(
    ([status, rows]) =>
      [Number(year), status as FederalFilingKey, rows] as const,
  ),
);

describe("ordinary income brackets", () => {
  it.each(cases)("%i %s matches the IRS totals", (year, status, rows) => {
    const brackets = getFederalTaxFigures(year).brackets[status];

    expect(brackets.slice(0, -1).map(({ max }) => max)).toEqual(
      rows.map(([top]) => top),
    );
    for (const [top, tax] of rows) {
      expect(taxOn(top, brackets)).toBeCloseTo(tax, 2);
    }
    expect(brackets[brackets.length - 1]).toMatchObject({
      max: Infinity,
      rate: TOP_RATE,
    });
  });

  it.each(Object.entries(PRINTED_2027))(
    "2027 %s matches the IRS totals",
    (status, taxes) => {
      const brackets =
        getFederalTaxFigures(2027).brackets[status as FederalFilingKey];
      taxes.forEach((tax, index) =>
        expect(taxOn(brackets[index].max, brackets)).toBeCloseTo(tax, 2),
      );
    },
  );
});

/** The calculator's own arithmetic, one dollar either side of each boundary. */
describe("TaxBracketCalculator at every boundary", () => {
  const boundaries = cases.flatMap(([year, status, rows]) =>
    rows.map(([top, tax], index) => [year, status, top, tax, index] as const),
  );
  const RATES = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, TOP_RATE];

  it.each(boundaries)(
    "%i %s at $%i of taxable income",
    (year, status, top, tax, index) => {
      const calculator = new TaxBracketCalculator(year);
      const deduction = getFederalTaxFigures(year).standardDeduction[status];
      const federalTaxOn = (taxable: number) =>
        calculator.calculateTaxes(
          profileFromEnteredFigures("user", year, {
            grossIncome: taxable + deduction,
            filingStatus: status as FilingStatus,
            stateOfResidence: "TX",
            ytd401kContribution: 0,
            ytdIraContribution: 0,
            ytdHsaContribution: 0,
            hasHdhp: false,
          }),
        ).federalTax;

      expect(federalTaxOn(top)).toBeCloseTo(tax, 2);
      expect(federalTaxOn(top - 1)).toBeCloseTo(tax - RATES[index], 2);
      expect(federalTaxOn(top + 1)).toBeCloseTo(tax + RATES[index + 1], 2);
    },
  );
});

describe("other yearly amounts", () => {
  /** [year, single and separate, joint, head of household] */
  it.each([
    [2024, 14600, 29200, 21900], // Rev. Proc. 2023-34
    [2025, 15750, 31500, 23625], // P.L. 119-21, in Rev. Proc. 2025-32 sec. 5
    [2026, 16100, 32200, 24150], // Rev. Proc. 2025-32
  ])("%i standard deduction", (year, single, joint, head) => {
    expect(getFederalTaxFigures(year).standardDeduction).toEqual({
      single,
      married_filing_separately: single,
      married_filing_jointly: joint,
      head_of_household: head,
    });
  });

  /** Tops of the 0% and 15% rates: Rev. Proc. 2025-32 sec. 4.03 for 2026. */
  it.each([
    ["single", 49450, 545500],
    ["married_filing_jointly", 98900, 613700],
    ["married_filing_separately", 49450, 306850],
    ["head_of_household", 66200, 579600],
  ])("2026 long-term gain rates for %s", (status, zeroTop, fifteenTop) => {
    const brackets =
      getFederalTaxFigures(2026).ltcgBrackets[status as FederalFilingKey];
    expect(brackets.map(({ rate }) => rate)).toEqual([0, 0.15, 0.2]);
    expect(brackets[0].max).toBe(zeroTop);
    expect(brackets[1].max).toBe(fifteenTop);
  });

  it.each(SUPPORTED_FEDERAL_TAX_YEARS)(
    "%i brackets are continuous for every status",
    (year) => {
      const { brackets, ltcgBrackets } = getFederalTaxFigures(year);
      for (const table of [
        ...Object.values(brackets),
        ...Object.values(ltcgBrackets),
      ]) {
        expect(table[0].min).toBe(0);
        table
          .slice(1)
          .forEach((bracket, index) =>
            expect(bracket.min).toBe(table[index].max),
          );
      }
    },
  );

  it("gives a qualifying surviving spouse the joint tables", () => {
    expect(toFederalFilingKey(FilingStatus.QUALIFYING_SURVIVING_SPOUSE)).toBe(
      "married_filing_jointly",
    );
  });
});

describe("years and amounts that are not available", () => {
  it.each([2023, 2028, 1999])("refuses %i by name", (year) => {
    expect(isSupportedTaxYear(year)).toBe(false);
    expect(() => getFederalTaxFigures(year)).toThrow(UnsupportedTaxYearError);
    const profile = profileFromEnteredFigures("user", year, {
      grossIncome: 50000,
      filingStatus: FilingStatus.SINGLE,
      stateOfResidence: "TX",
      ytd401kContribution: 0,
      ytdIraContribution: 0,
      ytdHsaContribution: 0,
      hasHdhp: false,
    });
    expect(() =>
      new TaxBracketCalculator(year).calculateTaxes(profile),
    ).toThrow(UnsupportedTaxYearError);
  });

  it("refuses the unpublished 2027 state and local tax limit", () => {
    const figures = getFederalTaxFigures(2027);
    expect(() =>
      limitStateAndLocalTax(figures, "single", 25_000, 90_000),
    ).toThrow(TaxFigureUnavailableError);
    // The limit is never below this, so no published figure is needed.
    expect(limitStateAndLocalTax(figures, "single", 8_000, 90_000)).toBe(8_000);
  });

  it.each(["2023-12-31", "2027-01-01"])("has no mileage rate for %s", (day) => {
    expect(() => getBusinessMileageRateCents(day)).toThrow(
      TaxFigureUnavailableError,
    );
  });
});

describe("state and local tax limit", () => {
  it.each([
    [2024, "single", 90_000, 10_000],
    [2024, "married_filing_separately", 90_000, 5_000],
    [2025, "single", 90_000, 40_000],
    [2025, "married_filing_separately", 90_000, 20_000],
    [2025, "single", 500_000, 40_000],
    // $40,000 less 30% of the $50,000 above $500,000.
    [2025, "single", 550_000, 25_000],
    [2025, "single", 900_000, 10_000],
    [2026, "single", 90_000, 40_400],
  ] as const)("%i %s with $%i of income", (year, status, income, limit) => {
    expect(
      limitStateAndLocalTax(
        getFederalTaxFigures(year),
        status,
        Infinity,
        income,
      ),
    ).toBe(limit);
  });
});

/** "Payment Due Dates" in each year's Form 1040-ES. */
describe("estimated tax due dates", () => {
  it.each([
    [2024, ["2024-04-15", "2024-06-17", "2024-09-16", "2025-01-15"]],
    [2025, ["2025-04-15", "2025-06-16", "2025-09-15", "2026-01-15"]],
    [2026, ["2026-04-15", "2026-06-15", "2026-09-15", "2027-01-15"]],
  ])("%i", (year, dates) => {
    expect(getEstimatedTaxDueDates(year).map(({ date }) => date)).toEqual(
      dates,
    );
  });

  it("moves past a weekend and Martin Luther King Jr. Day", () => {
    // January 15, 2028 is a Saturday and the 17th is the holiday.
    expect(getEstimatedTaxDueDates(2027)[3].date).toBe("2028-01-18");
  });
});
