/** What-ifs through the real calculator, with hand-worked expected values. */

import {
  describeContributionOverLimit,
  parseEnteredFigures,
  profileFromEnteredFigures,
} from "@/lib/tax/entered-figures";
import { categoryLimit } from "@/lib/tax/itemized-deductions";
import { getFederalTaxFigures } from "@/lib/tax/federal-tax-figures";
import {
  runScenario,
  ScenarioLimitError,
  validateScenario,
} from "@/lib/tax/scenario";
import { TaxBracketCalculator } from "@/lib/tax/services/TaxBracketCalculator";
import { TaxOptimizationEngine } from "@/lib/tax/services/TaxOptimizationEngine";
import { taxFigureErrorResponse } from "@/lib/tax/tax-error-response";
import type { FilingStatus } from "@/lib/tax/types/tax-profile.types";

const FIGURES = {
  grossIncome: 100000,
  filingStatus: "single" as FilingStatus,
  stateOfResidence: "TX",
  ytd401kContribution: 0,
  ytdIraContribution: 0,
  ytdHsaContribution: 0,
  hasHdhp: false,
};
const profile = profileFromEnteredFigures("user", 2026, FIGURES);
const calculator = new TaxBracketCalculator(2026);
const run = (scenario: object) =>
  runScenario(calculator, profile, { name: "What if", ...scenario });

/** 100,000 - 16,100 = 83,900; 5,800 + 22% x 33,500. */
const BASE_FEDERAL_TAX = 13170;

describe("runScenario", () => {
  it("works out the starting figures", () => {
    const result = run({});
    expect(result.taxableIncome).toBe(83900);
    expect(result.federalTax).toBeCloseTo(BASE_FEDERAL_TAX, 2);
    // Social Security and Medicare are 7.65% of wages.
    expect(result.totalTax).toBeCloseTo(BASE_FEDERAL_TAX + 7650, 2);
  });

  it("takes 401(k) money off income at the marginal rate", () => {
    expect(run({ additional401k: 10000 }).federalTax).toBeCloseTo(
      BASE_FEDERAL_TAX - 2200,
      2,
    );
  });

  it("taxes a Roth conversion as income that never arrives as cash", () => {
    const base = run({});
    const converted = run({ rothConversion: 10000 });
    expect(converted.federalTax).toBeCloseTo(BASE_FEDERAL_TAX + 2200, 2);
    expect(converted.takeHomePay).toBeCloseTo(base.takeHomePay - 2200, 2);
  });

  it("taxes a long-term gain at the gain rate", () => {
    expect(run({ capitalGainsRealized: 10000 }).federalTax).toBeCloseTo(
      BASE_FEDERAL_TAX + 1500,
      2,
    );
  });

  it("takes an income of 0 as 0, not as missing", () => {
    const result = run({ grossIncome: 0 });
    expect(result.taxableIncome).toBe(0);
    expect(result.totalTax).toBe(0);
  });

  it("refuses an amount above the same maximum as the entry form", () => {
    const check = (grossIncome: number) =>
      validateScenario({ name: "What if", grossIncome });
    expect(check(1_000_000_000)).toBeNull();
    expect(check(1_000_000_001)).toBe("grossIncome is too large");
    expect(check(Number.MAX_VALUE)).toBe("grossIncome is too large");
  });

  it("adds to contributions already made and stops at the legal limit", () => {
    expect(() => run({ additionalIra: 20000 })).toThrow(ScenarioLimitError);
  });
});

describe("entered figures", () => {
  it("fills in only the optional answers", () => {
    expect(
      parseEnteredFigures({
        grossIncome: 50000,
        filingStatus: "single",
        stateOfResidence: " tx ",
      }),
    ).toEqual({ ok: true, figures: { ...FIGURES, grossIncome: 50000 } });
  });

  it("refuses contributions above income", () => {
    expect(
      parseEnteredFigures({
        ...FIGURES,
        grossIncome: 5000,
        ytd401kContribution: 6000,
      }),
    ).toEqual({
      ok: false,
      error: "Contributions cannot be more than your income",
    });
  });

  it.each([
    // 24,500 + 11,250 for ages 60 to 63: Notice 2025-67.
    ["ytd401kContribution", 35750, "401(k)"],
    // 7,500 + 1,100: Notice 2025-67.
    ["ytdIraContribution", 8600, "IRA"],
    // 8,750 + 1,000: Rev. Proc. 2025-19.
    ["ytdHsaContribution", 9750, "HSA"],
  ])("allows %s up to the highest limit and no more", (field, most, name) => {
    expect(
      describeContributionOverLimit({ ...profile, [field]: most }),
    ).toBeNull();
    expect(
      describeContributionOverLimit({ ...profile, [field]: most + 1 }),
    ).toContain(name);
  });
});

describe("analysis of entered figures", () => {
  it("gives no asset location score without accounts", async () => {
    const result = await new TaxOptimizationEngine().analyzeAndRecommend(
      "user",
      profile,
    );
    expect(result.assetLocationScore).toBeNull();
  });
});

describe("categoryLimit", () => {
  it("has a limit only where the law sets one", () => {
    const figures = getFederalTaxFigures(2026);
    const limit = (id: string) =>
      categoryLimit(figures, "single", id, undefined);
    expect(limit("student_loan_interest")).toBe(2500);
    expect(limit("state_local_tax")).toBe(40400);
    expect(limit("charitable")).toBeUndefined();
    expect(
      categoryLimit(
        getFederalTaxFigures(2027),
        "single",
        "state_local_tax",
        undefined,
      ),
    ).toBeUndefined();
  });
});

describe("taxFigureErrorResponse", () => {
  it("leaves other errors to the route", () => {
    expect(taxFigureErrorResponse(new Error("database down"))).toBeNull();
  });
});
