/** Expected values are worked by hand from the IRS document named in each test. */

import { profileFromEnteredFigures } from "../entered-figures";
import { getFederalTaxFigures } from "../federal-tax-figures";
import {
  getDeductibleIraLimit,
  getHsaLimit,
  getIraLimit,
  getRothIraLimit,
  getWorkplaceDeferralLimit,
} from "../contribution-limits";
import {
  FilingStatus,
  TaxAccountType,
  type TaxProfile,
} from "../types/tax-profile.types";

const makeProfile = (
  taxYear: number,
  overrides: Partial<TaxProfile> = {},
): TaxProfile => ({
  ...profileFromEnteredFigures("user", taxYear, {
    grossIncome: 100_000,
    filingStatus: FilingStatus.SINGLE,
    stateOfResidence: "TX",
    ytd401kContribution: 0,
    ytdIraContribution: 0,
    ytdHsaContribution: 0,
    hasHdhp: true,
  }),
  ...overrides,
});
const covered = {
  accounts: [
    { accountType: TaxAccountType.TRADITIONAL_401K },
  ] as TaxProfile["accounts"],
};
const figures2025 = getFederalTaxFigures(2025);

describe("getIraLimit (Pub. 590-A, How Much Can Be Contributed)", () => {
  it("stops at compensation", () => {
    const profile = makeProfile(2025, { w2Income: 2_500 });
    expect(getIraLimit(profile, figures2025)).toBe(2_500);
  });

  it("counts net self-employment earnings after half of the tax on them", () => {
    // 5,000 x .9235 x .153 = 706.4775, half is 353.24. 5,000 - 353.24
    const profile = makeProfile(2025, {
      w2Income: 0,
      selfEmploymentIncome: 5_000,
      isSelfEmployed: true,
    });
    expect(getIraLimit(profile, figures2025)).toBeCloseTo(4_646.76, 2);
  });

  it("does not count pay already put into a 401(k), which box 1 leaves out", () => {
    const profile = makeProfile(2025, {
      w2Income: 10_000,
      ytd401kContribution: 8_000,
    });
    expect(getIraLimit(profile, figures2025)).toBe(2_000);
  });

  it("is not reduced by a self-employment loss", () => {
    const profile = makeProfile(2025, {
      w2Income: 6_000,
      selfEmploymentIncome: -4_000,
      isSelfEmployed: true,
    });
    expect(getIraLimit(profile, figures2025)).toBe(6_000);
  });

  it("adds the catch-up from age 50", () => {
    expect(getIraLimit(makeProfile(2025, { age: 49 }), figures2025)).toBe(
      7_000,
    );
    expect(getIraLimit(makeProfile(2025, { age: 50 }), figures2025)).toBe(
      8_000,
    );
  });
});

describe("getDeductibleIraLimit (Pub. 590-A, Worksheet 1-2)", () => {
  const joint = { filingStatus: FilingStatus.MARRIED_FILING_JOINTLY };

  it.each([
    ["at the start of the range", {}, 79_000, 7_000],
    // (89,000 - 84,000) x .70
    ["halfway", {}, 84_000, 3_500],
    // 873 x .70 = 611.10, rounded up to the next $10
    ["rounded up to $10", {}, 88_127, 620],
    // 100 x .70 = 70, but never less than 200 inside the range
    ["never under $200 inside the range", {}, 88_900, 200],
    ["at the end of the range", {}, 89_000, 0],
    // Age 50: (89,000 - 84,000) x .80
    ["at age 50", { age: 50 }, 84_000, 4_000],
    // Example 1's figures: 19,500 x .35 = 6,825. The printed example keeps
    // 6,825, but line 4 says to round up to a multiple of $10.
    ["on a joint return", joint, 126_500, 6_830],
    // 10,000 - 4,000 = 6,000 x .70
    [
      "when married filing separately",
      { filingStatus: FilingStatus.MARRIED_FILING_SEPARATELY },
      4_000,
      4_200,
    ],
  ])("%s", (_name, overrides, modifiedAgi, expected) => {
    const profile = makeProfile(2025, { ...covered, ...overrides });
    expect(getDeductibleIraLimit(profile, figures2025, modifiedAgi)).toBe(
      expected,
    );
  });

  it("has no income limit for someone without a plan at work", () => {
    expect(getDeductibleIraLimit(makeProfile(2025), figures2025, 500_000)).toBe(
      7_000,
    );
  });

  it("treats money put into a 401(k) this year as being covered", () => {
    const profile = makeProfile(2025, { ytd401kContribution: 1 });
    expect(getDeductibleIraLimit(profile, figures2025, 89_000)).toBe(0);
  });
});

describe("getRothIraLimit (Pub. 590-A, Worksheet 2-2)", () => {
  it.each([
    [150_000, 7_000],
    // The worksheet's own example: 7,000 - 1,000 / 15,000 x 7,000, up to $10
    [151_000, 6_540],
    // 7,000 x 100 / 15,000 = 46.67, but never less than 200
    [164_900, 200],
    [165_000, 0],
  ])("at modified AGI %d is %d", (modifiedAgi, expected) => {
    expect(getRothIraLimit(makeProfile(2025), figures2025, modifiedAgi)).toBe(
      expected,
    );
  });

  it("starts from compensation when that is lower (line 6)", () => {
    const profile = makeProfile(2025, { w2Income: 3_000 });
    expect(getRothIraLimit(profile, figures2025, 157_500)).toBe(1_500);
  });
});

describe("getWorkplaceDeferralLimit", () => {
  it.each([
    // Notice 2024-80: 23,500, 7,500 from 50, 11,250 from 60 to 63.
    [2025, 49, 200_000, 23_500, 23_500],
    [2025, 50, 200_000, 31_000, 31_000],
    [2025, 60, 200_000, 34_750, 34_750],
    [2025, 64, 200_000, 31_000, 31_000],
    [2025, 55, 10_000, 10_000, 10_000],
    [2025, 55, 0, 0, 0],
    // Notice 2025-67: above 150,000 of wages the 2026 catch-up must be Roth.
    [2026, 55, 150_000, 32_500, 32_500],
    [2026, 55, 150_001, 32_500, 24_500],
    // Notice 2026-66: 155,000 for 2027.
    [2027, 55, 155_000, 34_000, 34_000],
    [2027, 55, 155_001, 34_000, 25_500],
  ])(
    "%d, age %d, wages %d: %d in all, %d before tax",
    (taxYear, age, w2Income, total, beforeTax) => {
      const limit = getWorkplaceDeferralLimit(
        makeProfile(taxYear, { age, w2Income }),
        getFederalTaxFigures(taxYear),
      );
      expect(limit.total).toBe(total);
      expect(limit.beforeTax).toBe(beforeTax);
    },
  );
});

describe("getHsaLimit (Pub. 969: family cover means the plan covers someone else)", () => {
  it.each([
    ["single", {}, 4_300],
    ["married", { filingStatus: FilingStatus.MARRIED_FILING_JOINTLY }, 4_300],
    ["with a child", { dependents: [{}] as TaxProfile["dependents"] }, 4_300],
    ["age 55", { age: 55 }, 5_300],
  ])("uses the self-only amount when %s", (_name, overrides, expected) => {
    expect(getHsaLimit(makeProfile(2025, overrides), figures2025)).toBe(
      expected,
    );
  });
});
