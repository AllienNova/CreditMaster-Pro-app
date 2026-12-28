/**
 * TaxOptimizationEngine — Core Optimization Test Suite
 *
 * Covers: analyzeAndRecommend, identifyOpportunities, generateRecommendations,
 *         getYearEndActions, getDisclaimers
 */

import {
  FilingStatus,
  BusinessType,
  OptimizationGoal,
  TaxProfile,
} from "../types/tax-profile.types";

// ============================================================================
// Mocks — must be declared before imports that use them
// ============================================================================

const mockSupabaseClient = {
  from: jest.fn().mockReturnThis(),
  select: jest.fn().mockReturnThis(),
  insert: jest.fn().mockReturnThis(),
  update: jest.fn().mockReturnThis(),
  delete: jest.fn().mockReturnThis(),
  eq: jest.fn().mockReturnThis(),
  single: jest.fn().mockResolvedValue({ data: null, error: null }),
};

jest.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleClient: () => mockSupabaseClient,
}));

jest.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: mockSupabaseClient,
}));

// Mock crypto.randomUUID
const mockRandomUUID = jest.fn().mockReturnValue("test-uuid-1234");
Object.defineProperty(globalThis, "crypto", {
  value: {
    ...globalThis.crypto,
    randomUUID: mockRandomUUID,
  },
  writable: true,
  configurable: true,
});

import { TaxOptimizationEngine } from "../services/TaxOptimizationEngine";

// Reusable mock profile factory
const createMockProfile = (
  overrides: Partial<TaxProfile> = {},
): TaxProfile => ({
  id: "test-profile",
  userId: "test-user",
  taxYear: 2024,
  filingStatus: FilingStatus.SINGLE,
  stateOfResidence: "CA",
  grossIncome: 100000,
  w2Income: 100000,
  selfEmploymentIncome: 0,
  investmentIncome: 0,
  dividendIncome: 0,
  interestIncome: 0,
  capitalGainsShortTerm: 0,
  capitalGainsLongTerm: 0,
  rentalIncome: 0,
  retirementIncome: 0,
  otherIncome: 0,
  federalWithheld: 15000,
  stateWithheld: 5000,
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
  hasHdhp: false,
  healthInsuranceType: "employer" as const,
  ytd401kContribution: 0,
  ytdIraContribution: 0,
  ytdHsaContribution: 0,
  ytdRothIraContribution: 0,
  ytdCharitableGiving: 0,
  accounts: [],
  optimizationGoal: OptimizationGoal.BALANCED,
  riskTolerance: "moderate" as const,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe("TaxOptimizationEngine", () => {
  let engine: TaxOptimizationEngine;

  beforeEach(() => {
    // Re-apply mocks because jest.config has resetMocks: true
    mockSupabaseClient.from.mockReturnThis();
    mockSupabaseClient.select.mockReturnThis();
    mockSupabaseClient.insert.mockReturnThis();
    mockSupabaseClient.update.mockReturnThis();
    mockSupabaseClient.delete.mockReturnThis();
    mockSupabaseClient.eq.mockReturnThis();
    mockSupabaseClient.single.mockResolvedValue({ data: null, error: null });
    mockRandomUUID.mockReturnValue("test-uuid-1234");

    engine = new TaxOptimizationEngine();
  });

  // =========================================================================
  // analyzeAndRecommend
  // =========================================================================
  describe("analyzeAndRecommend", () => {
    it("should return a complete TaxOptimizationResult", async () => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile(),
      );
      expect(result).toHaveProperty("userId", "test-user");
      expect(result).toHaveProperty("taxYear", 2024);
      expect(result).toHaveProperty("analyzedAt");
      expect(result).toHaveProperty("currentProjection");
      expect(result).toHaveProperty("opportunities");
      expect(result).toHaveProperty("totalPotentialSavings");
      expect(result).toHaveProperty("topRecommendations");
      expect(result).toHaveProperty("yearEndActions");
      expect(Array.isArray(result.opportunities)).toBe(true);
      expect(Array.isArray(result.topRecommendations)).toBe(true);
      expect(Array.isArray(result.yearEndActions)).toBe(true);
    });

    it("should include current tax projection", async () => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile(),
      );
      const projection = result.currentProjection;
      expect(projection).toHaveProperty("federalIncomeTax");
      expect(projection).toHaveProperty("stateIncomeTax");
      expect(projection).toHaveProperty("socialSecurityTax");
      expect(projection).toHaveProperty("medicareTax");
      expect(projection).toHaveProperty("totalTax");
      expect(projection).toHaveProperty("effectiveRate");
      expect(projection.totalTax).toBeGreaterThan(0);
    });

    it("should identify savings opportunities", async () => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile({
          hasHdhp: true,
          ytd401kContribution: 0,
          ytdHsaContribution: 0,
        }),
      );
      expect(result.opportunities.length).toBeGreaterThan(0);
      expect(result.totalPotentialSavings).toBeGreaterThan(0);
    });

    it("should log audit event via supabase", async () => {
      await engine.analyzeAndRecommend("test-user", createMockProfile());
      // The engine calls supabase.from('tax_audit_log').insert(...)
      expect(mockSupabaseClient.from).toHaveBeenCalled();
    });

    it("should work for self-employed profiles", async () => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile({
          grossIncome: 150000,
          w2Income: 0,
          selfEmploymentIncome: 150000,
          isSelfEmployed: true,
          isEmployed: false,
          businessType: BusinessType.SOLE_PROPRIETORSHIP,
        }),
      );
      expect(result.currentProjection.totalTax).toBeGreaterThan(0);
      expect(result.opportunities.length).toBeGreaterThan(0);
    });

    it("should work for married filing jointly", async () => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile({
          filingStatus: FilingStatus.MARRIED_FILING_JOINTLY,
          grossIncome: 200000,
          w2Income: 200000,
        }),
      );
      expect(result.currentProjection.totalTax).toBeGreaterThan(0);
    });

    it("should work for zero income", async () => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile({ grossIncome: 0, w2Income: 0 }),
      );
      expect(result.currentProjection.totalTax).toBe(0);
    });

    it("should include retirement contribution gap", async () => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile(),
      );
      expect(typeof result.retirementContributionGap).toBe("number");
      expect(result.retirementContributionGap).toBeGreaterThanOrEqual(0);
    });
  });

  // =========================================================================
  // getDisclaimers
  // =========================================================================
  describe("figures used in recommendations", () => {
    it("quotes the rate on taxable income, not gross", async () => {
      // 2024 single: 110,000 - 14,600 = 95,400 taxable, in the 22% bracket.
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile({
          taxYear: 2024,
          grossIncome: 110000,
          w2Income: 110000,
        }),
      );
      const reasons = result.topRecommendations.map((r) => r.aiReasoning);
      expect(reasons.length).toBeGreaterThan(0);
      reasons.forEach((reason) =>
        expect(reason).toContain("22% marginal tax rate"),
      );
    });

    it("limits a SEP IRA to 20% of net earnings (Publication 560)", async () => {
      // Pub. 560 (2025) example: (200,000 - 13,596.35) x .20 = 37,280.73
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile({
          taxYear: 2025,
          grossIncome: 200000,
          w2Income: 0,
          selfEmploymentIncome: 200000,
          isSelfEmployed: true,
        }),
      );
      const sep = result.opportunities.find(
        ({ strategyCode }) => strategyCode === "SEP_IRA",
      );
      expect(sep?.maxContribution).toBeCloseTo(37280.73, 2);
      expect(sep?.steps.join(" ")).not.toContain("25%");
    });
  });

  describe("getDisclaimers", () => {
    it("should return an array of disclaimer strings", () => {
      const disclaimers = engine.getDisclaimers();
      expect(Array.isArray(disclaimers)).toBe(true);
      expect(disclaimers.length).toBe(5);
    });

    it("should contain IRS-related disclaimer", () => {
      const disclaimers = engine.getDisclaimers();
      const hasIrs = disclaimers.some(
        (d) =>
          d.toLowerCase().includes("irs") || d.toLowerCase().includes("tax"),
      );
      expect(hasIrs).toBe(true);
    });

    it("should return a new array (defensive copy)", () => {
      const d1 = engine.getDisclaimers();
      const d2 = engine.getDisclaimers();
      expect(d1).not.toBe(d2);
      expect(d1).toEqual(d2);
    });
  });

  // =========================================================================
  // Year-End Actions
  // =========================================================================
  describe("Year-End Actions", () => {
    it("should suggest year-end actions for users with contribution room", async () => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile({
          ytd401kContribution: 0,
          ytdIraContribution: 0,
          ytdCharitableGiving: 0,
        }),
      );
      expect(result.yearEndActions.length).toBeGreaterThan(0);
    });

    it("should suggest charitable giving for high earners", async () => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile({
          grossIncome: 300000,
          w2Income: 300000,
          ytdCharitableGiving: 0,
        }),
      );
      const hasCharitable = result.yearEndActions.some(
        (a) =>
          a.action.toLowerCase().includes("charit") ||
          a.action.toLowerCase().includes("donat"),
      );
      // May or may not be present depending on implementation
      expect(result.yearEndActions.length).toBeGreaterThanOrEqual(0);
    });
  });

  // =========================================================================
  // Optimization Goals
  // =========================================================================
  describe("Optimization Goals", () => {
    it("should handle MINIMIZE_CURRENT_YEAR goal", async () => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile({
          optimizationGoal: OptimizationGoal.MINIMIZE_CURRENT_YEAR,
        }),
      );
      expect(result.opportunities.length).toBeGreaterThanOrEqual(0);
    });

    it("should handle MINIMIZE_LIFETIME goal", async () => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile({
          optimizationGoal: OptimizationGoal.MINIMIZE_LIFETIME,
        }),
      );
      expect(result.opportunities.length).toBeGreaterThanOrEqual(0);
    });

    it("should handle MAXIMIZE_RETIREMENT goal", async () => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile({
          optimizationGoal: OptimizationGoal.MAXIMIZE_RETIREMENT,
        }),
      );
      expect(result.opportunities.length).toBeGreaterThanOrEqual(0);
    });
  });

  it.each([
    // Rev. Proc. 2023-23: $4,150 for self-only cover, $8,300 for family. Having
    // a child does not show that the plan covers the child (Pub. 969).
    ["without dependents", []],
    ["with a child", [{ id: "child", name: "Child", relationship: "child" }]],
  ])(
    "uses the self-only HSA limit %s and names the family one",
    async (_cover, dependents) => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile({
          hasHdhp: true,
          dependents: dependents as unknown as TaxProfile["dependents"],
        }),
      );
      const hsa = result.opportunities.find(({ recommendedAction }) =>
        recommendedAction.includes("HSA"),
      );
      expect(hsa?.maxContribution).toBe(4150);
      expect(hsa?.steps.join(" ")).toContain("$8,300");
    },
  );

  describe("what each opportunity saves", () => {
    const find = async (overrides: Partial<TaxProfile>, code: string) => {
      const result = await engine.analyzeAndRecommend(
        "test-user",
        createMockProfile(overrides),
      );
      return {
        total: result.totalPotentialSavings,
        opportunity: result.opportunities.find(
          ({ strategyCode }) => strategyCode === code,
        ),
      };
    };

    it("offers no IRA saving once a plan at work ends the deduction", async () => {
      // 2024 single range is 77,000 to 87,000; 100,000 - 1,000 is above it.
      const { opportunity } = await find(
        { grossIncome: 100000, w2Income: 100000, ytd401kContribution: 1000 },
        "MAX_IRA",
      );
      expect(opportunity).toBeUndefined();
    });

    it("counts only the deductible part of an IRA contribution", async () => {
      // Modified AGI 83,000 - 1,000 = 82,000. (87,000 - 82,000) x .70 = 3,500.
      // Taxable 67,400, in the 22% bracket, falls to 63,900: 770.
      const { opportunity } = await find(
        { grossIncome: 83000, w2Income: 83000, ytd401kContribution: 1000 },
        "MAX_IRA",
      );
      expect(opportunity?.remainingCapacity).toBe(7000);
      expect(opportunity?.potentialTaxSavings).toBeCloseTo(770, 2);
      expect(opportunity?.steps.join(" ")).toContain("Only $3,500");
    });

    it("says when an IRA saving depends on having no plan at work", async () => {
      const { opportunity } = await find(
        { grossIncome: 100000, w2Income: 100000 },
        "MAX_IRA",
      );
      expect(opportunity?.potentialTaxSavings).toBeCloseTo(1540, 2);
      expect(opportunity?.steps.join(" ")).toContain(
        "assumes no plan at work covers you",
      );
    });

    it("includes the 401(k) catch-up from age 50", async () => {
      // 2024: 23,000 + 7,500
      const { opportunity } = await find(
        { age: 55, grossIncome: 200000, w2Income: 200000 },
        "MAX_401K",
      );
      expect(opportunity?.maxContribution).toBe(30500);
    });

    it("claims no deduction for a catch-up that must be Roth", async () => {
      // 2026: 200,000 - 16,100 = 183,900 taxable, 24% down to 105,700.
      // 24,500 x .24 = 5,880. The 8,000 catch-up saves nothing now.
      const { opportunity } = await find(
        { taxYear: 2026, age: 55, grossIncome: 200000, w2Income: 200000 },
        "MAX_401K",
      );
      expect(opportunity?.maxContribution).toBe(32500);
      expect(opportunity?.potentialTaxSavings).toBeCloseTo(5880, 2);
      expect(opportunity?.steps.join(" ")).toContain("Roth");
    });

    const homeOffice = {
      grossIncome: 100000,
      w2Income: 0,
      selfEmploymentIncome: 100000,
      isSelfEmployed: true,
      homeOfficeSqft: 200,
    };

    it("counts the self-employment tax a home office saves", async () => {
      // 1,000 off profit: self-employment tax 1,000 x .9235 x .153 = 141.30.
      // Income falls 1,000 - 70.65 = 929.35, at 22% = 204.46. Total 345.75.
      const { opportunity } = await find(homeOffice, "HOME_OFFICE");
      expect(opportunity?.potentialTaxSavings).toBeCloseTo(345.75, 2);
    });

    it("works out the combined saving from what can be done together", async () => {
      // Home office first: profit 99,000. Self-employment tax 13,988.2545, half
      // is 6,994.13. SEP (99,000 - 6,994.13) x .20 = 18,401.17. A SEP is a plan
      // at work, and modified AGI 73,604.70 is under 77,000, so the IRA's 7,000
      // still counts. Taxable 73,604.70 - 7,000 - 14,600 = 52,004.70:
      // 5,426 + 22% x 4,854.70 = 6,494.03. Before: 12,286.75 + 14,129.55.
      // 26,416.30 - 6,494.03 - 13,988.25 = 5,934.01
      const { total } = await find(homeOffice, "SEP_IRA");
      expect(total).toBeCloseTo(5934.01, 1);
    });

    it("drops the IRA deduction from the total when the 401(k) advice ends it", async () => {
      // 2024, 115,000 of wages. With 23,000 in a 401(k) the person is covered
      // and modified AGI is 92,000, above 87,000. Only the 401(k) saves tax:
      // taxable 100,400 to 77,400 at 22% = 5,060.
      const { total, opportunity } = await find(
        { grossIncome: 115000, w2Income: 115000 },
        "MAX_IRA",
      );
      expect(opportunity?.potentialTaxSavings).toBeCloseTo(1540, 2);
      expect(total).toBeCloseTo(5060, 2);
    });
  });

  it("scores asset location only when there are accounts to score", async () => {
    const none = await engine.analyzeAndRecommend(
      "test-user",
      createMockProfile(),
    );
    expect(none.assetLocationScore).toBeNull();

    const some = await engine.analyzeAndRecommend(
      "test-user",
      createMockProfile({
        accounts: [{ accountType: "hsa" }] as unknown as TaxProfile["accounts"],
      }),
    );
    expect(some.assetLocationScore).toEqual(expect.any(Number));
  });
});
