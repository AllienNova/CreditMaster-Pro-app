import { getFederalTaxFigures } from "../federal-tax-figures";
import {
  calculateSelfEmploymentTax,
  calculateSepIraLimit,
} from "../self-employment-tax";

describe("calculateSelfEmploymentTax (Schedule SE)", () => {
  const { fica } = getFederalTaxFigures(2026); // wage base 184,500

  it("taxes 92.35% of profit at 15.3% below the wage base", () => {
    // 100,000 x .9235 = 92,350; x .153 = 14,129.55
    const result = calculateSelfEmploymentTax(100_000, 0, fica);
    expect(result.netEarnings).toBeCloseTo(92_350, 2);
    expect(result.tax).toBeCloseTo(14_129.55, 2);
    expect(result.deduction).toBeCloseTo(7_064.775, 2);
  });

  it("stops the Social Security part at the wage base", () => {
    // 230,875 x .029 = 6,695.375; 184,500 x .124 = 22,878
    expect(calculateSelfEmploymentTax(250_000, 0, fica).tax).toBeCloseTo(
      29_573.375,
      2,
    );
  });

  it("lets wages use up the wage base first (lines 8 and 9)", () => {
    // 184,500 - 150,000 = 34,500 x .124 = 4,278; 92,350 x .029 = 2,678.15
    expect(calculateSelfEmploymentTax(100_000, 150_000, fica).tax).toBeCloseTo(
      6_956.15,
      2,
    );
    expect(calculateSelfEmploymentTax(100_000, 200_000, fica).tax).toBeCloseTo(
      2_678.15,
      2,
    );
  });

  it.each([0, -5_000])("is zero for a profit of %d", (profit) => {
    expect(calculateSelfEmploymentTax(profit, 0, fica)).toEqual({
      netEarnings: 0,
      tax: 0,
      deduction: 0,
    });
  });
});

describe("calculateSepIraLimit (Publication 560)", () => {
  it("stops at the year's dollar limit", () => {
    const figures = getFederalTaxFigures(2025);
    expect(calculateSepIraLimit(1_000_000, 0, figures)).toBe(70_000);
  });

  it("is zero for a loss", () => {
    expect(calculateSepIraLimit(-1, 0, getFederalTaxFigures(2025))).toBe(0);
  });
});
