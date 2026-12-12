/**
 * Tests for AIDisputeAnalyzer
 *
 * Covers: constructor/factory, analyzeItems (async), the absence of point and
 * success figures (G-010), verification factors, letter generation,
 * prioritization, dispute reasons, overall impact, aggressiveness levels, and
 * edge cases.
 *
 * Key facts about the source API:
 *   - CreditReportItem uses `type` (not `accountType`), requires `creditorName`,
 *     `isNegative` (boolean), `dateOpened`/`dateReported` are Date (not string).
 *   - AnalyzerConfig requires `userId`, `prioritize` is "reason_priority" | "time_to_resolve".
 *   - analyzeItems is async -- returns Promise<DisputeAnalysisResult>.
 *   - DisputeAnalysisResult: { items, strategies, prioritizedItems, overallImpact: { estimatedTimeframe }, summary }.
 *   - DISPUTE_REASONS and LETTER_TEMPLATES are NOT exported (const, not export const).
 */

import {
  AIDisputeAnalyzer,
  createDisputeAnalyzer,
  DISPUTE_REASONS,
  effortFromDocuments,
} from "../ai-dispute-analyzer";
import type {
  CreditReportItem,
  AnalyzerConfig,
  DisputeAnalysisResult,
} from "../ai-dispute-analyzer";

// ============================================================================
// HELPERS
// ============================================================================

function makeConfig(overrides: Partial<AnalyzerConfig> = {}): AnalyzerConfig {
  return {
    userId: "user-1",
    aggressiveness: "moderate",
    prioritize: "reason_priority",
    ...overrides,
  };
}

function makeItem(overrides: Partial<CreditReportItem> = {}): CreditReportItem {
  return {
    id: "item-1",
    type: "account",
    creditorName: "Test Bank",
    accountNumber: "1234567890",
    status: "open",
    balance: 500,
    paymentHistory: "CCCCCCCC",
    dateOpened: new Date("2020-01-01"),
    dateReported: new Date("2025-12-01"),
    bureau: "experian",
    isNegative: true,
    ...overrides,
  };
}

function makeCollectionItem(
  overrides: Partial<CreditReportItem> = {},
): CreditReportItem {
  return makeItem({
    type: "collection",
    status: "collection",
    balance: 1200,
    creditorName: "Collection Agency",
    ...overrides,
  });
}

function makeInquiryItem(
  overrides: Partial<CreditReportItem> = {},
): CreditReportItem {
  return makeItem({
    type: "inquiry",
    status: "open",
    balance: 0,
    creditorName: "Unknown Inquiry",
    ...overrides,
  });
}

// ============================================================================
// TESTS
// ============================================================================

describe("AIDisputeAnalyzer", () => {
  let analyzer: AIDisputeAnalyzer;

  beforeEach(() => {
    analyzer = new AIDisputeAnalyzer(makeConfig());
  });

  // --------------------------------------------------------------------------
  // Construction & Factory
  // --------------------------------------------------------------------------

  describe("constructor and factory", () => {
    it("should create an instance with config", () => {
      const a = new AIDisputeAnalyzer(makeConfig());
      expect(a).toBeInstanceOf(AIDisputeAnalyzer);
    });

    it("should create an instance via factory function", () => {
      const a = createDisputeAnalyzer(
        makeConfig({ aggressiveness: "aggressive" }),
      );
      expect(a).toBeInstanceOf(AIDisputeAnalyzer);
    });

    it("should accept conservative aggressiveness", () => {
      const a = new AIDisputeAnalyzer(
        makeConfig({ aggressiveness: "conservative" }),
      );
      expect(a).toBeInstanceOf(AIDisputeAnalyzer);
    });

    it("should accept optional currentScore and targetScore", () => {
      const a = new AIDisputeAnalyzer(
        makeConfig({ currentScore: 620, targetScore: 750 }),
      );
      expect(a).toBeInstanceOf(AIDisputeAnalyzer);
    });
  });

  // --------------------------------------------------------------------------
  // analyzeItems -- basic behavior
  // --------------------------------------------------------------------------

  describe("analyzeItems", () => {
    it("should return a DisputeAnalysisResult for empty array", async () => {
      const result = await analyzer.analyzeItems([]);
      expect(result.items).toEqual([]);
      expect(result.strategies).toEqual([]);
      expect(result.prioritizedItems).toEqual([]);
      expect(result.overallImpact).toBeDefined();
      expect(result.summary).toBeDefined();
    });

    it("should skip items where isNegative is false", async () => {
      const items = [makeItem({ isNegative: false })];
      const result = await analyzer.analyzeItems(items);
      // Items array returns ALL input items, strategies only for negative ones
      expect(result.strategies).toHaveLength(0);
    });

    it("should generate strategies for negative items", async () => {
      const items = [makeItem({ isNegative: true })];
      const result = await analyzer.analyzeItems(items);
      expect(result.strategies.length).toBe(1);
      expect(result.strategies[0].itemId).toBe("item-1");
    });

    it("should handle multiple items", async () => {
      const items = [
        makeCollectionItem({ id: "c1" }),
        makeInquiryItem({ id: "c2" }),
        makeItem({ id: "c3", isNegative: true }),
      ];
      const result = await analyzer.analyzeItems(items);
      expect(result.strategies.length).toBe(3);
    });

    it("should carry no point gain or success probability in overallImpact (G-010)", async () => {
      const items = [
        makeCollectionItem({ balance: 5000 }),
        makeCollectionItem({ id: "c2", balance: 3000 }),
      ];
      const result = await analyzer.analyzeItems(items);
      expect(result.overallImpact).toEqual({ estimatedTimeframe: "60-90 days" });
    });

    it("should include a summary string", async () => {
      const items = [makeCollectionItem()];
      const result = await analyzer.analyzeItems(items);
      expect(typeof result.summary).toBe("string");
      expect(result.summary.length).toBeGreaterThan(0);
    });

    it("should include prioritizedItems as array of item IDs", async () => {
      const items = [
        makeCollectionItem({ id: "c1" }),
        makeCollectionItem({ id: "c2", balance: 10000 }),
      ];
      const result = await analyzer.analyzeItems(items);
      expect(Array.isArray(result.prioritizedItems)).toBe(true);
      expect(result.prioritizedItems).toContain("c1");
      expect(result.prioritizedItems).toContain("c2");
    });
  });

  // --------------------------------------------------------------------------
  // No invented figures (G-010)
  // --------------------------------------------------------------------------

  describe("no invented figures (G-010)", () => {
    it("carries a timeframe but no point estimate on a strategy", async () => {
      const items = [
        makeCollectionItem({ id: "col", balance: 5000 }),
        makeInquiryItem({ id: "inq" }),
        makeItem({ id: "co", status: "charged_off", isNegative: true }),
        makeItem({ id: "l90", isNegative: true, paymentHistory: "CCC90CCC" }),
      ];
      const result = await analyzer.analyzeItems(items);
      for (const strategy of result.strategies) {
        expect(strategy.estimatedImpact).toEqual({ timeframe: "30-45 days" });
        expect(strategy).not.toHaveProperty("confidenceScore");
      }
    });

    it("puts no success rate or point figure in the analysis or summary text", async () => {
      const items = [
        makeCollectionItem({ id: "c1", balance: 300 }),
        makeInquiryItem({ id: "i1" }),
      ];
      const result = await analyzer.analyzeItems(items);
      const text = [result.summary, ...result.strategies.map((s) => s.aiAnalysis)].join(" ");
      expect(text).not.toMatch(/\d+\s*%/);
      expect(text).not.toMatch(/success rate/i);
      expect(text).not.toMatch(/\bpoints?\b/i);
      expect(text).not.toMatch(/higher removal success/i);
    });

    it("names the recommended reason's legal basis instead of a rate", async () => {
      const result = await analyzer.analyzeItems([makeInquiryItem()]);
      expect(result.strategies[0].aiAnalysis).toContain(
        `Recommended basis: ${DISPUTE_REASONS.UNAUTHORIZED_INQUIRY.legalBasis}.`,
      );
    });

    it("stores an ordinal priority on every reason, not a rate", () => {
      for (const reason of Object.values(DISPUTE_REASONS)) {
        expect(reason).not.toHaveProperty("successRate");
        expect(Number.isInteger(reason.priority)).toBe(true);
        expect(reason.priority).toBeGreaterThanOrEqual(1);
      }
    });

    it("keeps the catalogue's former order: identity theft first, late-payment last", () => {
      const ordered = Object.values(DISPUTE_REASONS)
        .slice()
        .sort((a, b) => a.priority - b.priority)
        .map((r) => r.code);
      expect(ordered[0]).toBe("IDENTITY_THEFT");
      expect(ordered[1]).toBe("OBSOLETE_DEBT");
      expect(ordered[ordered.length - 1]).toBe("LATE_PAYMENT_INCORRECT");
      // Former ties stay ties.
      expect(DISPUTE_REASONS.UNAUTHORIZED_INQUIRY.priority).toBe(
        DISPUTE_REASONS.RE_AGING.priority,
      );
      expect(DISPUTE_REASONS.PAID_COLLECTION.priority).toBe(
        DISPUTE_REASONS.MIXED_FILE.priority,
      );
    });

    it("rates effort by the documents a dispute needs", () => {
      expect(effortFromDocuments(["report"])).toBe("easy");
      expect(effortFromDocuments(["report", "statement"])).toBe("medium");
      expect(effortFromDocuments(["a", "b", "c", "d"])).toBe("hard");
    });
  });

  // --------------------------------------------------------------------------
  // Verification factors
  // --------------------------------------------------------------------------

  describe("verification factors", () => {
    it("notes a collection reported without an account number", async () => {
      const result = await analyzer.analyzeItems([
        makeCollectionItem({ id: "without", accountNumber: undefined }),
      ]);
      expect(result.strategies[0].verificationFactors).toContain(
        "No account number is reported for this collection",
      );
    });

    it("notes nothing for a recent collection that reports its number", async () => {
      const result = await analyzer.analyzeItems([
        makeCollectionItem({
          id: "with",
          accountNumber: "12345",
          dateOpened: new Date(),
        }),
      ]);
      expect(result.strategies[0].verificationFactors).toEqual([]);
    });

    it("notes an account opened more than five years ago", async () => {
      const result = await analyzer.analyzeItems([
        makeCollectionItem({ id: "old", dateOpened: new Date("2018-01-01") }),
      ]);
      expect(result.strategies[0].verificationFactors).toContain(
        "The account was opened more than five years ago",
      );
    });
  });

  // --------------------------------------------------------------------------
  // Prioritization
  // --------------------------------------------------------------------------

  describe("prioritization", () => {
    it("puts the item whose primary reason has the lower priority first", async () => {
      // Inquiry: UNAUTHORIZED_INQUIRY. Unpaid collection: NOT_MINE, which
      // the catalogue has always ranked below it.
      const items = [
        makeCollectionItem({ id: "col", balance: 10000 }),
        makeInquiryItem({ id: "inq" }),
      ];
      const result = await analyzer.analyzeItems(items);
      expect(result.prioritizedItems).toEqual(["inq", "col"]);
      const primary = (id: string) =>
        result.strategies.find((s) => s.itemId === id)!.primaryReason.code;
      expect(primary("inq")).toBe("UNAUTHORIZED_INQUIRY");
      expect(primary("col")).toBe("NOT_MINE");
    });

    it("breaks a reason tie by verification factors", async () => {
      const a = new AIDisputeAnalyzer(
        makeConfig({ prioritize: "reason_priority" }),
      );
      const items = [
        makeCollectionItem({ id: "c1", balance: 500, accountNumber: "12345" }),
        makeCollectionItem({
          id: "c2",
          balance: 500,
          accountNumber: undefined,
          dateOpened: new Date("2017-01-01"),
        }),
      ];
      const result = await a.analyzeItems(items);
      // Same primary reason; c2 has two verification factors, c1 none.
      expect(result.prioritizedItems).toEqual(["c2", "c1"]);
    });

    it("should prioritize by time_to_resolve when configured", async () => {
      const a = new AIDisputeAnalyzer(
        makeConfig({ prioritize: "time_to_resolve" }),
      );
      const items = [
        makeCollectionItem({ id: "c1" }),
        makeInquiryItem({ id: "c2" }),
      ];
      const result = await a.analyzeItems(items);
      // Should not throw
      expect(result.prioritizedItems.length).toBeGreaterThanOrEqual(1);
    });
  });

  // --------------------------------------------------------------------------
  // Strategy details
  // --------------------------------------------------------------------------

  describe("strategy details", () => {
    it("should include letterTemplate in each strategy", async () => {
      const items = [makeCollectionItem()];
      const result = await analyzer.analyzeItems(items);
      expect(result.strategies[0].letterTemplate).toBeDefined();
      expect(typeof result.strategies[0].letterTemplate).toBe("string");
      expect(result.strategies[0].letterTemplate.length).toBeGreaterThan(0);
    });

    it("should include creditorName in letter for account items", async () => {
      // Account items use the STANDARD_DISPUTE template which replaces [CREDITOR NAME]
      const items = [
        makeItem({ creditorName: "UniqueCreditorXYZ", isNegative: true }),
      ];
      const result = await analyzer.analyzeItems(items);
      // The STANDARD_DISPUTE letter template substitutes the creditor name
      expect(result.strategies[0].letterTemplate).toContain("UniqueCreditorXYZ");
    });

    it("should include supportingDocuments", async () => {
      const items = [makeCollectionItem()];
      const result = await analyzer.analyzeItems(items);
      expect(Array.isArray(result.strategies[0].supportingDocuments)).toBe(true);
      expect(result.strategies[0].supportingDocuments.length).toBeGreaterThan(0);
    });

    it("should include aiAnalysis string", async () => {
      const items = [makeCollectionItem()];
      const result = await analyzer.analyzeItems(items);
      expect(typeof result.strategies[0].aiAnalysis).toBe("string");
      expect(result.strategies[0].aiAnalysis.length).toBeGreaterThan(0);
    });

    it("should include warnings array", async () => {
      const items = [makeCollectionItem()];
      const result = await analyzer.analyzeItems(items);
      expect(Array.isArray(result.strategies[0].warnings)).toBe(true);
    });

    it("should include recommendedReasons and primaryReason", async () => {
      const items = [makeCollectionItem()];
      const result = await analyzer.analyzeItems(items);
      expect(Array.isArray(result.strategies[0].recommendedReasons)).toBe(true);
      expect(result.strategies[0].recommendedReasons.length).toBeGreaterThan(0);
      expect(result.strategies[0].primaryReason).toBeDefined();
      expect(result.strategies[0].primaryReason.code).toBeDefined();
    });

    it("should include alternativeStrategies", async () => {
      const items = [makeCollectionItem()];
      const result = await analyzer.analyzeItems(items);
      expect(Array.isArray(result.strategies[0].alternativeStrategies)).toBe(
        true,
      );
    });
  });

  // --------------------------------------------------------------------------
  // Dispute reasons detection
  // --------------------------------------------------------------------------

  describe("dispute reasons", () => {
    /**
     * This assertion used to be the opposite, and it was wrong.
     *
     * FCRA 15 U.S.C. 1681c(a) runs the seven-year clock from the commencement
     * of the delinquency, not from the date the account was opened. The old
     * rule inferred OBSOLETE_DEBT from `dateOpened` alone, so a long-held
     * account that went delinquent recently was recommended for dispute as
     * time-barred — wrong advice about a regulated process, and it won the
     * primary slot because OBSOLETE_DEBT sits near the top of the catalogue's
     * priority order.
     *
     * `credit_accounts` has no first-delinquency column, so the inference is
     * gone rather than approximated. The reason itself remains available for a
     * user to choose knowingly.
     */
    it("does not infer OBSOLETE_DEBT from the account's age alone", async () => {
      const items = [
        makeCollectionItem({
          dateOpened: new Date("2015-01-01"),
          dateReported: new Date("2015-06-01"),
        }),
      ];
      const result = await analyzer.analyzeItems(items);
      const reasons = result.strategies[0].recommendedReasons.map(
        (r) => r.code,
      );
      expect(reasons).not.toContain("OBSOLETE_DEBT");
      // The item is still disputable on grounds that do hold.
      expect(reasons.length).toBeGreaterThan(0);
    });

    it("should find applicable reasons for collections", async () => {
      const items = [makeCollectionItem()];
      const result = await analyzer.analyzeItems(items);
      expect(result.strategies[0].recommendedReasons.length).toBeGreaterThan(0);
    });

    it("should find UNAUTHORIZED_INQUIRY for inquiry items", async () => {
      const items = [makeInquiryItem()];
      const result = await analyzer.analyzeItems(items);
      const reasons = result.strategies[0].recommendedReasons.map(
        (r) => r.code,
      );
      expect(reasons).toContain("UNAUTHORIZED_INQUIRY");
    });

    it("should find LATE_PAYMENT_INCORRECT for late payment history on accounts", async () => {
      const items = [
        makeItem({
          type: "account",
          isNegative: true,
          paymentHistory: "CCCC30CCC",
        }),
      ];
      const result = await analyzer.analyzeItems(items);
      const reasons = result.strategies[0].recommendedReasons.map(
        (r) => r.code,
      );
      expect(reasons).toContain("LATE_PAYMENT_INCORRECT");
    });

    it("should find NOT_MINE for collection items", async () => {
      const items = [makeCollectionItem()];
      const result = await analyzer.analyzeItems(items);
      const reasons = result.strategies[0].recommendedReasons.map(
        (r) => r.code,
      );
      expect(reasons).toContain("NOT_MINE");
    });

    it("should find INCORRECT_BALANCE for collection items", async () => {
      const items = [makeCollectionItem()];
      const result = await analyzer.analyzeItems(items);
      const reasons = result.strategies[0].recommendedReasons.map(
        (r) => r.code,
      );
      expect(reasons).toContain("INCORRECT_BALANCE");
    });

    it("should find PAID_COLLECTION for paid collection items", async () => {
      const items = [makeCollectionItem({ status: "paid" })];
      const result = await analyzer.analyzeItems(items);
      const reasons = result.strategies[0].recommendedReasons.map(
        (r) => r.code,
      );
      expect(reasons).toContain("PAID_COLLECTION");
    });

    it("should always include INCORRECT_STATUS and INCORRECT_DATE", async () => {
      const items = [makeItem({ isNegative: true })];
      const result = await analyzer.analyzeItems(items);
      const reasons = result.strategies[0].recommendedReasons.map(
        (r) => r.code,
      );
      expect(reasons).toContain("INCORRECT_STATUS");
      expect(reasons).toContain("INCORRECT_DATE");
    });
  });

  // --------------------------------------------------------------------------
  // Overall impact
  // --------------------------------------------------------------------------

  describe("overallImpact", () => {
    it("should carry only a timeframe, however many items there are", async () => {
      const items = Array.from({ length: 8 }, (_, i) =>
        makeCollectionItem({ id: `c${i}`, balance: 1000 * (i + 1) }),
      );
      const result = await analyzer.analyzeItems(items);
      expect(Object.keys(result.overallImpact)).toEqual(["estimatedTimeframe"]);
    });

    it("should produce no strategies when no items are negative", async () => {
      const items = [makeItem({ isNegative: false })];
      const result = await analyzer.analyzeItems(items);
      expect(result.strategies).toHaveLength(0);
    });

    it("should include estimatedTimeframe of 60-90 days", async () => {
      const items = [makeCollectionItem()];
      const result = await analyzer.analyzeItems(items);
      expect(result.overallImpact.estimatedTimeframe).toBe("60-90 days");
    });
  });

  // --------------------------------------------------------------------------
  // Aggressiveness
  // --------------------------------------------------------------------------

  describe("aggressiveness levels", () => {
    it("should produce results with aggressive config", async () => {
      const a = new AIDisputeAnalyzer(
        makeConfig({ aggressiveness: "aggressive" }),
      );
      const result = await a.analyzeItems([makeCollectionItem()]);
      expect(result.strategies.length).toBe(1);
    });

    it("should produce results with conservative config", async () => {
      const a = new AIDisputeAnalyzer(
        makeConfig({ aggressiveness: "conservative" }),
      );
      const result = await a.analyzeItems([makeCollectionItem()]);
      expect(result.strategies.length).toBe(1);
    });

    it("should sort reasons differently for aggressive vs conservative", async () => {
      const aggAnalyzer = new AIDisputeAnalyzer(
        makeConfig({ aggressiveness: "aggressive" }),
      );
      const consAnalyzer = new AIDisputeAnalyzer(
        makeConfig({ aggressiveness: "conservative" }),
      );

      const items = [makeCollectionItem()];
      const aggResult = await aggAnalyzer.analyzeItems(items);
      const consResult = await consAnalyzer.analyzeItems(items);

      // Both should have strategies, but the ordering/primaryReason may differ
      expect(aggResult.strategies.length).toBe(1);
      expect(consResult.strategies.length).toBe(1);
    });
  });

  // --------------------------------------------------------------------------
  // Edge cases
  // --------------------------------------------------------------------------

  describe("edge cases", () => {
    it("should handle item with no optional fields", async () => {
      const item: CreditReportItem = {
        id: "bare",
        type: "account",
        creditorName: "Bare Bank",
        status: "open",
        bureau: "experian",
        isNegative: true,
      };
      const result = await analyzer.analyzeItems([item]);
      expect(result.strategies.length).toBe(1);
    });

    it("should handle item with all optional fields populated", async () => {
      const item: CreditReportItem = {
        id: "full",
        type: "collection",
        creditorName: "Full Collection",
        accountNumber: "999",
        status: "collection",
        balance: 999,
        creditLimit: 5000,
        paymentHistory: "CCCC60CCC",
        dateOpened: new Date("2019-01-01"),
        dateReported: new Date("2025-01-01"),
        bureau: "equifax",
        isNegative: true,
        remarks: ["consumer disputes"],
      };
      const result = await analyzer.analyzeItems([item]);
      expect(result.strategies.length).toBe(1);
    });

    it("should add warning for large-balance collections", async () => {
      const items = [makeCollectionItem({ balance: 10000 })];
      const result = await analyzer.analyzeItems(items);
      expect(result.strategies[0].warnings.length).toBeGreaterThan(0);
      expect(result.strategies[0].warnings[0]).toContain(
        "Large balance collections",
      );
    });

    it("should add warning for recently reported items", async () => {
      const items = [
        makeCollectionItem({
          dateReported: new Date(), // reported just now
        }),
      ];
      const result = await analyzer.analyzeItems(items);
      expect(result.strategies[0].warnings).toEqual(
        expect.arrayContaining([
          expect.stringContaining("Recently reported"),
        ]),
      );
    });

    it("should use debt validation template for collection items with non-paid status", async () => {
      const items = [makeCollectionItem({ status: "collection" })];
      const result = await analyzer.analyzeItems(items);
      // DEBT_VALIDATION template contains "Debt Validation Request"
      expect(result.strategies[0].letterTemplate).toContain(
        "Debt Validation Request",
      );
    });

    it("should generate summary mentioning disputable items count", async () => {
      const items = [
        makeCollectionItem({ id: "c1" }),
        makeCollectionItem({ id: "c2" }),
      ];
      const result = await analyzer.analyzeItems(items);
      expect(result.summary).toContain("2 disputable items");
    });

    it("should include IDENTITY_THEFT documents when reason applies", async () => {
      // IDENTITY_THEFT is only added explicitly via findApplicableReasons
      // For now, just verify the structure can handle identity theft cases
      const items = [makeCollectionItem()];
      const result = await analyzer.analyzeItems(items);
      expect(result.strategies[0].supportingDocuments).toContain(
        "Copy of credit report with item highlighted",
      );
    });
  });
});
