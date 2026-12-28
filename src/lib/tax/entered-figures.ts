/**
 * Figures a person types into a tax form, checked and turned into a TaxProfile.
 *
 * Income, filing status and state are required. There is no default for any of
 * them: a default produces a confident answer about somebody else.
 */

import { z } from "zod";
import {
  getFederalTaxFigures,
  type ContributionLimits,
} from "@/lib/tax/federal-tax-figures";
import { getStateTaxInfo } from "@/lib/tax/types/tax-jurisdiction.types";
import {
  BusinessType,
  FilingStatus,
  OptimizationGoal,
  type TaxProfile,
} from "@/lib/tax/types/tax-profile.types";

export const MAX_AMOUNT = 1_000_000_000;

const amount = (label: string) =>
  z
    .number({ error: `${label} must be a number` })
    .min(0, `${label} must be 0 or more`)
    .max(MAX_AMOUNT, `${label} is too large`);

export const enteredFiguresSchema = z
  .object({
    grossIncome: amount("Income"),
    filingStatus: z.enum(FilingStatus, { error: "Choose a filing status" }),
    stateOfResidence: z
      .string({ error: "Choose a state" })
      .trim()
      .toUpperCase()
      .refine((code) => getStateTaxInfo(code) !== null, "Choose a state"),
    ytd401kContribution: amount("401(k) contributions").default(0),
    ytdIraContribution: amount("IRA contributions").default(0),
    ytdHsaContribution: amount("HSA contributions").default(0),
    hasHdhp: z
      .boolean({ error: "Health plan answer must be true or false" })
      .default(false),
  })
  .refine(
    (figures) =>
      figures.ytd401kContribution +
        figures.ytdIraContribution +
        figures.ytdHsaContribution <=
      figures.grossIncome,
    { error: "Contributions cannot be more than your income" },
  );

export type EnteredFigures = z.infer<typeof enteredFiguresSchema>;

export type EnteredFiguresResult =
  | { ok: true; figures: EnteredFigures }
  | { ok: false; error: string };

export function parseEnteredFigures(input: unknown): EnteredFiguresResult {
  const parsed = enteredFiguresSchema.safeParse(input);
  if (parsed.success) return { ok: true, figures: parsed.data };
  return { ok: false, error: parsed.error.issues[0].message };
}

const REQUIRED_FIELDS = [
  "grossIncome",
  "filingStatus",
  "stateOfResidence",
] as const;

/** True when the body carries any figure, so it must be complete and valid. */
export function hasEnteredFigures(input: unknown): boolean {
  if (typeof input !== "object" || input === null) return false;
  return [
    ...REQUIRED_FIELDS,
    "ytd401kContribution",
    "ytdIraContribution",
    "ytdHsaContribution",
    "hasHdhp",
  ].some((field) => field in input);
}

/** The whole income is treated as wages, because that is all the form asks. */
export function profileFromEnteredFigures(
  userId: string,
  taxYear: number,
  figures: EnteredFigures,
): TaxProfile {
  const now = new Date();
  return {
    id: crypto.randomUUID(),
    userId,
    taxYear,
    filingStatus: figures.filingStatus,
    stateOfResidence: figures.stateOfResidence,

    grossIncome: figures.grossIncome,
    w2Income: figures.grossIncome,
    selfEmploymentIncome: 0,
    investmentIncome: 0,
    dividendIncome: 0,
    interestIncome: 0,
    capitalGainsShortTerm: 0,
    capitalGainsLongTerm: 0,
    rentalIncome: 0,
    retirementIncome: 0,
    otherIncome: 0,

    federalWithheld: 0,
    stateWithheld: 0,
    estimatedPayments: 0,

    dependents: [],
    isEmployed: true,
    isSelfEmployed: false,
    businessType: BusinessType.NONE,

    mortgageInterest: 0,
    propertyTaxes: 0,
    stateTaxesPaid: 0,
    charitableDonations: 0,
    medicalExpenses: 0,
    studentLoanInterest: 0,
    educatorExpenses: 0,

    hasHdhp: figures.hasHdhp,
    healthInsuranceType: "employer",
    accounts: [],

    ytd401kContribution: figures.ytd401kContribution,
    ytdIraContribution: figures.ytdIraContribution,
    ytdRothIraContribution: 0,
    ytdHsaContribution: figures.ytdHsaContribution,
    ytdCharitableGiving: 0,

    optimizationGoal: OptimizationGoal.BALANCED,
    riskTolerance: "moderate",
    createdAt: now,
    updatedAt: now,
  };
}

const USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/** The most anyone may put in, at the age with the largest catch-up amount. */
function highestAllowed(limits: ContributionLimits) {
  return {
    "401(k)": limits.traditional401k + limits.traditional401kCatchUp60To63,
    IRA: limits.ira + limits.iraCatchUp,
    HSA: limits.hsaFamily + limits.hsaCatchUp,
  };
}

/**
 * A message when a contribution is above the year's highest possible limit, or
 * null. The calculator deducts whatever it is given, so an amount nobody may
 * contribute would show a tax saving nobody can have. Age and coverage are not
 * known, so the most generous limit is used.
 */
export function describeContributionOverLimit(
  profile: Pick<
    TaxProfile,
    | "taxYear"
    | "ytd401kContribution"
    | "ytdIraContribution"
    | "ytdRothIraContribution"
    | "ytdHsaContribution"
  >,
): string | null {
  const highest = highestAllowed(getFederalTaxFigures(profile.taxYear).limits);
  const paid = {
    "401(k)": profile.ytd401kContribution,
    IRA: profile.ytdIraContribution + (profile.ytdRothIraContribution ?? 0),
    HSA: profile.ytdHsaContribution,
  };
  for (const account of ["401(k)", "IRA", "HSA"] as const) {
    if (paid[account] > highest[account]) {
      return `${account} contributions of ${USD.format(paid[account])} are above the most anyone can put in for ${profile.taxYear} (${USD.format(highest[account])})`;
    }
  }
  return null;
}
