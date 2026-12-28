/**
 * Federal tax figures, keyed by tax year.
 *
 * This is the ONLY place in src/ where a year-specific federal amount is
 * written. Everything else asks for a year. A year that is not here throws
 * UnsupportedTaxYearError: answering with a neighbouring year's figures gives a
 * plausible wrong number, which is worse than no number.
 *
 * Every amount was read from the IRS document named beside it (irs.gov, read
 * 2026-12-27). Adding a year means reading that year's documents, not scaling.
 */

import type { FilingStatus } from "./types/tax-profile.types";

export interface TaxBracket {
  min: number;
  max: number;
  rate: number;
}

/** A qualifying surviving spouse uses the joint tables, so has no own key. */
export type FederalFilingKey =
  | "single"
  | "married_filing_jointly"
  | "married_filing_separately"
  | "head_of_household";

type ByFilingKey<T> = Record<FederalFilingKey, T>;
export type FederalTaxBrackets = ByFilingKey<TaxBracket[]>;

export interface PhaseOutRange {
  start: number;
  end: number;
}

export interface ContributionLimits {
  traditional401k: number;
  traditional401kCatchUp: number;
  /** Replaces the age 50 catch-up in the years a person turns 60 to 63. */
  traditional401kCatchUp60To63: number;
  /**
   * Above this much in last year's wages, catch-up money must be Roth (IRC
   * section 414(v)(7)(A)). Null in the years before the rule applies.
   */
  rothCatchUpWageThreshold: number | null;
  /** Total additions to a defined contribution plan, employer money included. */
  total401kLimit: number;
  /** One limit shared by all of a person's traditional and Roth IRAs. */
  ira: number;
  iraCatchUp: number;
  hsaIndividual: number;
  hsaFamily: number;
  hsaCatchUp: number;
  sepIra: number;
  sepIraPercentLimit: number;
}

export interface SaltRule {
  cap: number;
  /** Modified AGI above which the cap shrinks. Null when the year has none. */
  phaseDownStart: number | null;
  phaseDownRate: number;
  floor: number;
}

export interface FicaRates {
  socialSecurityEmployee: number;
  socialSecurityEmployer: number;
  socialSecurityWageBase: number;
  medicareEmployee: number;
  medicareEmployer: number;
  additionalMedicareRate: number;
  /** 12.4% Social Security plus 2.9% Medicare. */
  selfEmploymentRate: number;
  selfEmploymentDeduction: number;
}

export interface FederalTaxFigures {
  taxYear: number;
  brackets: FederalTaxBrackets;
  ltcgBrackets: FederalTaxBrackets;
  standardDeduction: ByFilingKey<number>;
  limits: ContributionLimits;
  rothIraPhaseOut: ByFilingKey<PhaseOutRange>;
  /** Applies when the contributor is covered by a workplace plan. */
  traditionalIraPhaseOut: ByFilingKey<PhaseOutRange>;
  /** Null when no IRS document states the year's cap yet. */
  salt: ByFilingKey<SaltRule> | null;
  studentLoanInterestMax: number;
  educatorExpensesMax: number;
  qualifiedCharitableDistributionMax: number;
  fica: FicaRates;
}

export class UnsupportedTaxYearError extends Error {
  constructor(readonly taxYear: number) {
    super(
      `Federal tax figures are not available for ${taxYear}. Supported years: ${SUPPORTED_FEDERAL_TAX_YEARS.join(", ")}.`,
    );
    this.name = "UnsupportedTaxYearError";
  }
}

/** A supported year for which one particular amount is not published. */
export class TaxFigureUnavailableError extends Error {
  constructor(
    readonly taxYear: number,
    readonly figure: string,
  ) {
    super(`The ${taxYear} ${figure} is not available yet.`);
    this.name = "TaxFigureUnavailableError";
  }
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

/** IRC section 1(j)(2): the seven ordinary rates, unchanged 2024 to 2027. */
const ORDINARY_RATES = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37] as const;
/** IRC section 1(h). */
const LONG_TERM_GAIN_RATES = [0, 0.15, 0.2] as const;

function toBrackets(
  upperBounds: readonly number[],
  rates: readonly number[],
): TaxBracket[] {
  return rates.map((rate, index) => ({
    min: index === 0 ? 0 : upperBounds[index - 1],
    max: upperBounds[index] ?? Infinity,
    rate,
  }));
}

function mapFilingKeys<T, U>(
  source: ByFilingKey<T>,
  convert: (value: T) => U,
): ByFilingKey<U> {
  return {
    single: convert(source.single),
    married_filing_jointly: convert(source.married_filing_jointly),
    married_filing_separately: convert(source.married_filing_separately),
    head_of_household: convert(source.head_of_household),
  };
}

const ordinary = (bounds: ByFilingKey<readonly number[]>) =>
  mapFilingKeys(bounds, (upper) => toBrackets(upper, ORDINARY_RATES));
const longTermGains = (bounds: ByFilingKey<readonly number[]>) =>
  mapFilingKeys(bounds, (upper) => toBrackets(upper, LONG_TERM_GAIN_RATES));

/** Unindexed: Notice 2026-66 p.4 and the earlier notices all state $0-$10,000. */
const SEPARATE_FILER_PHASE_OUT: PhaseOutRange = { start: 0, end: 10_000 };

/** Single and head of household share one range in every notice cited below. */
function phaseOut(
  single: PhaseOutRange,
  joint: PhaseOutRange,
): ByFilingKey<PhaseOutRange> {
  return {
    single,
    head_of_household: single,
    married_filing_jointly: joint,
    married_filing_separately: SEPARATE_FILER_PHASE_OUT,
  };
}

/** Married filing separately uses half of each amount (Schedule A, line 5e). */
function salt(rule: SaltRule): ByFilingKey<SaltRule> {
  return {
    single: rule,
    head_of_household: rule,
    married_filing_jointly: rule,
    married_filing_separately: {
      cap: rule.cap / 2,
      phaseDownStart:
        rule.phaseDownStart === null ? null : rule.phaseDownStart / 2,
      // The worksheet halves the reduced amount, so the 30% rate is halved too.
      phaseDownRate: rule.phaseDownRate / 2,
      floor: rule.floor / 2,
    },
  };
}

/** Rates: IRS Topic 751 and Schedule SE. Only the wage base moves each year. */
function fica(socialSecurityWageBase: number): FicaRates {
  return {
    socialSecurityEmployee: 0.062,
    socialSecurityEmployer: 0.062,
    socialSecurityWageBase,
    medicareEmployee: 0.0145,
    medicareEmployer: 0.0145,
    additionalMedicareRate: 0.009,
    selfEmploymentRate: 0.153,
    selfEmploymentDeduction: 0.5,
  };
}

// ---------------------------------------------------------------------------
// 2024
// ---------------------------------------------------------------------------

const FIGURES_2024: FederalTaxFigures = {
  taxYear: 2024,
  // Rev. Proc. 2023-34, section 3.01, tables 1-4.
  brackets: ordinary({
    single: [11_600, 47_150, 100_525, 191_950, 243_725, 609_350],
    married_filing_jointly: [
      23_200, 94_300, 201_050, 383_900, 487_450, 731_200,
    ],
    married_filing_separately: [
      11_600, 47_150, 100_525, 191_950, 243_725, 365_600,
    ],
    head_of_household: [16_550, 63_100, 100_500, 191_950, 243_700, 609_350],
  }),
  // Rev. Proc. 2023-34, section 3.03.
  ltcgBrackets: longTermGains({
    single: [47_025, 518_900],
    married_filing_jointly: [94_050, 583_750],
    married_filing_separately: [47_025, 291_850],
    head_of_household: [63_000, 551_350],
  }),
  // Rev. Proc. 2023-34, section 3.15(1).
  standardDeduction: {
    single: 14_600,
    married_filing_jointly: 29_200,
    married_filing_separately: 14_600,
    head_of_household: 21_900,
  },
  limits: {
    // Notice 2023-75.
    traditional401k: 23_000,
    traditional401kCatchUp: 7_500,
    traditional401kCatchUp60To63: 7_500, // the higher amount starts in 2025
    rothCatchUpWageThreshold: null,
    total401kLimit: 69_000,
    ira: 7_000,
    iraCatchUp: 1_000,
    sepIra: 69_000,
    sepIraPercentLimit: 0.25, // Pub. 560
    // Rev. Proc. 2023-23, section 2.01(1); catch-up: Pub. 969.
    hsaIndividual: 4_150,
    hsaFamily: 8_300,
    hsaCatchUp: 1_000,
  },
  // Notice 2023-75.
  rothIraPhaseOut: phaseOut(
    { start: 146_000, end: 161_000 },
    { start: 230_000, end: 240_000 },
  ),
  traditionalIraPhaseOut: phaseOut(
    { start: 77_000, end: 87_000 },
    { start: 123_000, end: 143_000 },
  ),
  // IRC section 164(b)(6) before the 2025 change: $10,000 ($5,000 separate).
  salt: salt({
    cap: 10_000,
    phaseDownStart: null,
    phaseDownRate: 0,
    floor: 10_000,
  }),
  studentLoanInterestMax: 2_500, // Rev. Proc. 2023-34, section 3.30
  educatorExpensesMax: 300, // Rev. Proc. 2023-34, section 3.13
  qualifiedCharitableDistributionMax: 105_000, // Notice 2023-75
  fica: fica(168_600), // 2024 Form 1040-ES, SE worksheet line 5
};

// ---------------------------------------------------------------------------
// 2025
// ---------------------------------------------------------------------------

const FIGURES_2025: FederalTaxFigures = {
  taxYear: 2025,
  // Rev. Proc. 2024-40, section 2.01, tables 1-4 (pp. 5-6).
  brackets: ordinary({
    single: [11_925, 48_475, 103_350, 197_300, 250_525, 626_350],
    married_filing_jointly: [
      23_850, 96_950, 206_700, 394_600, 501_050, 751_600,
    ],
    married_filing_separately: [
      11_925, 48_475, 103_350, 197_300, 250_525, 375_800,
    ],
    head_of_household: [17_000, 64_850, 103_350, 197_300, 250_500, 626_350],
  }),
  // Rev. Proc. 2024-40, section 2.03 (p. 7).
  ltcgBrackets: longTermGains({
    single: [48_350, 533_400],
    married_filing_jointly: [96_700, 600_050],
    married_filing_separately: [48_350, 300_000],
    head_of_household: [64_750, 566_700],
  }),
  // Rev. Proc. 2025-32, section 3.01. This REPLACES Rev. Proc. 2024-40 section
  // 2.15(1) ($15,000 single) after P.L. 119-21 section 70102 raised 2025.
  standardDeduction: {
    single: 15_750,
    married_filing_jointly: 31_500,
    married_filing_separately: 15_750,
    head_of_household: 23_625,
  },
  limits: {
    // Notice 2024-80 (pp. 1-4).
    traditional401k: 23_500,
    traditional401kCatchUp: 7_500,
    traditional401kCatchUp60To63: 11_250,
    rothCatchUpWageThreshold: null,
    total401kLimit: 70_000,
    ira: 7_000,
    iraCatchUp: 1_000,
    sepIra: 70_000,
    sepIraPercentLimit: 0.25, // Pub. 560
    // Rev. Proc. 2024-25, section 2.01(1); catch-up: Pub. 969.
    hsaIndividual: 4_300,
    hsaFamily: 8_550,
    hsaCatchUp: 1_000,
  },
  // Notice 2024-80 (pp. 4-5).
  rothIraPhaseOut: phaseOut(
    { start: 150_000, end: 165_000 },
    { start: 236_000, end: 246_000 },
  ),
  traditionalIraPhaseOut: phaseOut(
    { start: 79_000, end: 89_000 },
    { start: 126_000, end: 146_000 },
  ),
  // 2025 Instructions for Schedule A, State and Local Tax Deduction Worksheet.
  salt: salt({
    cap: 40_000,
    phaseDownStart: 500_000,
    phaseDownRate: 0.3,
    floor: 10_000,
  }),
  studentLoanInterestMax: 2_500, // Rev. Proc. 2024-40, section 2.30
  educatorExpensesMax: 300, // Rev. Proc. 2024-40, section 2.13
  qualifiedCharitableDistributionMax: 108_000, // Notice 2024-80 (p. 5)
  fica: fica(176_100), // 2025 Form 1040-ES, SE worksheet line 5
};

// ---------------------------------------------------------------------------
// 2026
// ---------------------------------------------------------------------------

const FIGURES_2026: FederalTaxFigures = {
  taxYear: 2026,
  // Rev. Proc. 2025-32, section 4.01, tables 1-4 (pp. 10-12).
  brackets: ordinary({
    single: [12_400, 50_400, 105_700, 201_775, 256_225, 640_600],
    married_filing_jointly: [
      24_800, 100_800, 211_400, 403_550, 512_450, 768_700,
    ],
    married_filing_separately: [
      12_400, 50_400, 105_700, 201_775, 256_225, 384_350,
    ],
    head_of_household: [17_700, 67_450, 105_700, 201_750, 256_200, 640_600],
  }),
  // Rev. Proc. 2025-32, section 4.03 (p. 13).
  ltcgBrackets: longTermGains({
    single: [49_450, 545_500],
    married_filing_jointly: [98_900, 613_700],
    married_filing_separately: [49_450, 306_850],
    head_of_household: [66_200, 579_600],
  }),
  // Rev. Proc. 2025-32, section 4.14 (p. 18).
  standardDeduction: {
    single: 16_100,
    married_filing_jointly: 32_200,
    married_filing_separately: 16_100,
    head_of_household: 24_150,
  },
  limits: {
    // Notice 2025-67.
    traditional401k: 24_500,
    traditional401kCatchUp: 8_000,
    traditional401kCatchUp60To63: 11_250,
    rothCatchUpWageThreshold: 150_000, // 2025 wages
    total401kLimit: 72_000,
    ira: 7_500,
    iraCatchUp: 1_100,
    sepIra: 72_000,
    sepIraPercentLimit: 0.25, // Pub. 560
    // Rev. Proc. 2025-19, section 2.01(1); catch-up: Pub. 969.
    hsaIndividual: 4_400,
    hsaFamily: 8_750,
    hsaCatchUp: 1_000,
  },
  // Notice 2025-67.
  rothIraPhaseOut: phaseOut(
    { start: 153_000, end: 168_000 },
    { start: 242_000, end: 252_000 },
  ),
  traditionalIraPhaseOut: phaseOut(
    { start: 81_000, end: 91_000 },
    { start: 129_000, end: 149_000 },
  ),
  // Pub. 505 (2026), What's New: $40,400, reduced above $505,000, floor $10,000.
  // The 30% rate is from the DRAFT 2026 Schedule A instructions, worksheet
  // line 7. The first 2026 Form 1040-ES still printed the 2025 amounts.
  salt: salt({
    cap: 40_400,
    phaseDownStart: 505_000,
    phaseDownRate: 0.3,
    floor: 10_000,
  }),
  studentLoanInterestMax: 2_500, // Rev. Proc. 2025-32, section 4.29
  educatorExpensesMax: 350, // Rev. Proc. 2025-32, section 4.12
  qualifiedCharitableDistributionMax: 111_000, // Notice 2025-67
  fica: fica(184_500), // 2026 Form 1040-ES, SE worksheet line 5
};

// ---------------------------------------------------------------------------
// 2027
// ---------------------------------------------------------------------------

const FIGURES_2027: FederalTaxFigures = {
  taxYear: 2027,
  // Rev. Proc. 2026-35, section 3.01, tables 1-4.
  brackets: ordinary({
    single: [12_800, 52_025, 109_125, 208_325, 264_550, 661_375],
    married_filing_jointly: [
      25_600, 104_050, 218_250, 416_650, 529_100, 793_650,
    ],
    married_filing_separately: [
      12_800, 52_025, 109_125, 208_325, 264_550, 396_825,
    ],
    head_of_household: [18_250, 69_650, 109_100, 208_300, 264_550, 661_350],
  }),
  // Rev. Proc. 2026-35, section 3.03.
  ltcgBrackets: longTermGains({
    single: [51_050, 563_200],
    married_filing_jointly: [102_100, 633_600],
    married_filing_separately: [51_050, 316_800],
    head_of_household: [68_350, 598_400],
  }),
  // Rev. Proc. 2026-35, section 3.15(1).
  standardDeduction: {
    single: 16_600,
    married_filing_jointly: 33_200,
    married_filing_separately: 16_600,
    head_of_household: 24_925,
  },
  limits: {
    // Notice 2026-66.
    traditional401k: 25_500,
    traditional401kCatchUp: 8_500,
    traditional401kCatchUp60To63: 11_750,
    rothCatchUpWageThreshold: 155_000, // 2026 wages
    total401kLimit: 75_000,
    ira: 7_500,
    iraCatchUp: 1_100,
    sepIra: 75_000,
    sepIraPercentLimit: 0.25, // Pub. 560
    // Rev. Proc. 2026-24, annual contribution limitation; catch-up: Pub. 969.
    hsaIndividual: 4_500,
    hsaFamily: 9_000,
    hsaCatchUp: 1_000,
  },
  // Notice 2026-66 (pp. 3-4).
  rothIraPhaseOut: phaseOut(
    { start: 158_000, end: 173_000 },
    { start: 250_000, end: 260_000 },
  ),
  traditionalIraPhaseOut: phaseOut(
    { start: 83_000, end: 93_000 },
    { start: 133_000, end: 153_000 },
  ),
  // No IRS document read states the 2027 cap.
  salt: null,
  studentLoanInterestMax: 2_500, // Rev. Proc. 2026-35, section 3.31
  educatorExpensesMax: 350, // Rev. Proc. 2026-35, section 3.13
  qualifiedCharitableDistributionMax: 114_000, // Notice 2026-66 (p. 5)
  fica: fica(192_300), // IRS Topic 751
};

// ---------------------------------------------------------------------------
// Access
// ---------------------------------------------------------------------------

const FIGURES_BY_YEAR: ReadonlyMap<number, FederalTaxFigures> = new Map(
  [FIGURES_2024, FIGURES_2025, FIGURES_2026, FIGURES_2027].map((figures) => [
    figures.taxYear,
    figures,
  ]),
);

export const SUPPORTED_FEDERAL_TAX_YEARS: readonly number[] = [
  ...FIGURES_BY_YEAR.keys(),
];

export function isSupportedTaxYear(taxYear: number): boolean {
  return FIGURES_BY_YEAR.has(taxYear);
}

/** @throws UnsupportedTaxYearError when the year has no verified figures. */
export function getFederalTaxFigures(taxYear: number): FederalTaxFigures {
  const figures = FIGURES_BY_YEAR.get(taxYear);
  if (!figures) throw new UnsupportedTaxYearError(taxYear);
  return figures;
}

export function toFederalFilingKey(
  status: FilingStatus | `${FilingStatus}`,
): FederalFilingKey {
  return status === "qualifying_surviving_spouse"
    ? "married_filing_jointly"
    : (status as FederalFilingKey);
}

/**
 * Net Investment Income Tax thresholds, set by IRC section 1411(b) and not
 * indexed. Instructions for Form 8960.
 */
export const NIIT_RATE = 0.038;
export const NIIT_THRESHOLDS: Record<`${FilingStatus}`, number> = {
  single: 200_000,
  head_of_household: 200_000,
  married_filing_jointly: 250_000,
  qualifying_surviving_spouse: 250_000,
  married_filing_separately: 125_000,
};

/**
 * Additional Medicare Tax thresholds, not indexed. Instructions for Form 8959.
 * A surviving spouse is $200,000 here but $250,000 for the NIIT above.
 */
export const ADDITIONAL_MEDICARE_THRESHOLDS: Record<`${FilingStatus}`, number> =
  {
    single: 200_000,
    head_of_household: 200_000,
    married_filing_jointly: 250_000,
    qualifying_surviving_spouse: 200_000,
    married_filing_separately: 125_000,
  };

/** The lowest the state and local tax limit ever goes (IRC section 164(b)). */
export function getSaltFloor(filingKey: FederalFilingKey): number {
  return filingKey === "married_filing_separately" ? 5_000 : 10_000;
}

/**
 * Deductible state and local tax after the year's cap.
 *
 * @throws TaxFigureUnavailableError when the amount is above the permanent
 * floor and the year's cap is unknown. At or below the floor every rule allows
 * the full amount, so no cap is needed.
 */
export function limitStateAndLocalTax(
  figures: FederalTaxFigures,
  filingKey: FederalFilingKey,
  taxPaid: number,
  modifiedAgi: number,
): number {
  if (figures.salt === null) {
    const floor = getSaltFloor(filingKey);
    if (taxPaid <= floor) return taxPaid;
    throw new TaxFigureUnavailableError(
      figures.taxYear,
      "state and local tax deduction limit",
    );
  }
  const { cap, phaseDownStart, phaseDownRate, floor } = figures.salt[filingKey];
  const excess =
    phaseDownStart === null ? 0 : Math.max(0, modifiedAgi - phaseDownStart);
  return Math.min(taxPaid, Math.max(floor, cap - excess * phaseDownRate));
}

/**
 * Business standard mileage rate, in cents per mile, by the first day it
 * applies. Table at irs.gov/tax-professionals/standard-mileage-rates (reviewed
 * 28 July 2026), which splits 2026 at July 1. No 2027 rate was published there.
 */
const BUSINESS_MILEAGE_RATES = [
  { from: "2024-01-01", cents: 67 },
  { from: "2025-01-01", cents: 70 },
  { from: "2026-01-01", cents: 72.5 },
  { from: "2026-07-01", cents: 76 },
] as const;
const MILEAGE_RATES_END = "2026-12-31";

/** @throws TaxFigureUnavailableError when no published rate covers the date. */
export function getBusinessMileageRateCents(isoDate: string): number {
  const day = isoDate.slice(0, 10);
  const rate = [...BUSINESS_MILEAGE_RATES]
    .reverse()
    .find(({ from }) => from <= day);
  if (!rate || day > MILEAGE_RATES_END) {
    throw new TaxFigureUnavailableError(
      Number(day.slice(0, 4)),
      "business mileage rate",
    );
  }
  return rate.cents;
}

/**
 * Interest rate on underpayments by individuals, by calendar quarter. Table at
 * irs.gov/payments/quarterly-interest-rates; the first quarter of 2027 is from
 * Internal Revenue Bulletin 2026-50. Later quarters were not published.
 */
const UNDERPAYMENT_RATES: Readonly<Record<number, readonly number[]>> = {
  2024: [0.08, 0.08, 0.08, 0.08],
  2025: [0.07, 0.07, 0.07, 0.07],
  2026: [0.07, 0.06, 0.07, 0.07],
  2027: [0.08],
};

/**
 * @param taxYear The tax year being worked out, named in the error.
 * @throws TaxFigureUnavailableError when the quarter's rate is not published
 */
export function getUnderpaymentRate(
  year: number,
  quarter: 1 | 2 | 3 | 4,
  taxYear: number,
): number {
  const rate = UNDERPAYMENT_RATES[year]?.[quarter - 1];
  if (rate === undefined) {
    throw new TaxFigureUnavailableError(taxYear, "underpayment interest rate");
  }
  return rate;
}
