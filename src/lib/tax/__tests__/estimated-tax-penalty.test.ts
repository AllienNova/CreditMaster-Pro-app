import { calculateInstallmentPenalty } from "../estimated-tax-penalty";

describe("calculateInstallmentPenalty (Form 2210 worksheet)", () => {
  it("uses 7% throughout 2025", () => {
    // Table 2 days: (76 + 15) + (92 + 92 + 15) + (92 + 92 + 92)
    //   + (105 + 105 + 105 + 90) = 971. 1,000 x 971 x .07 / 365 = 186.22
    const { penalty, rates } = calculateInstallmentPenalty(2025, 1_000);
    expect(rates).toEqual([0.07, 0.07, 0.07, 0.07]);
    expect(penalty).toBeCloseTo(186.22, 2);
  });

  it("charges the 7% rate that began in January 2025 on tax year 2024", () => {
    // 1,000 x (566 x .08 / 366 + 405 x .07 / 365) = 201.39
    const { penalty } = calculateInstallmentPenalty(2024, 1_000);
    expect(penalty).toBeCloseTo(201.39, 2);
  });

  it("refuses a year without published rates, unless given one", () => {
    expect(() => calculateInstallmentPenalty(2027, 1_000)).toThrow(
      "The 2027 underpayment interest rate is not available yet.",
    );
    // The last period has February 29, 2028 in it: 106 x 3 + 91 = 409 days.
    // 1,000 x .08 x (91 + 199 + 276) / 365 + 1,000 x .08 x 409 / 366 = 213.45
    const { penalty } = calculateInstallmentPenalty(2027, 1_000, 0.08);
    expect(penalty).toBeCloseTo(213.45, 2);
  });
});
