/**
 * Tests for NegotiationService
 *
 * The scripts and agreements are pure string composition. The goodwill letter's
 * body is not: it comes from the model, so the AI layer is mocked here — an
 * external HTTP service, the one thing these tests are allowed to stand in for.
 * What leaves the machine is read at the HTTP adapter itself in
 * goodwill-model-boundary.test.ts.
 *
 * The goodwill assertions used to be `letter.length > 0`, which passed because
 * the service returned the literal placeholder "[AI-generated letter would
 * appear here based on the prompt]". A test that a placeholder satisfies is
 * not testing anything, so they assert the letter around the body and exactly
 * what the model was given.
 *
 * Note: NegotiationUserInfo is NOT exported from negotiation-service.ts,
 * so we inline the type shape here.
 */

const mockGenerateGoodwillLetterBody = jest.fn();
jest.mock("@/lib/ai-orchestrator", () => ({
  getAIOrchestrator: () => ({
    generateGoodwillLetterBody: (...args: unknown[]) =>
      mockGenerateGoodwillLetterBody(...args),
  }),
}));

import { negotiationService } from "../negotiation-service";

const GENERATED_BODY =
  "I am writing about the payment that was due on June 15, 2024.";

beforeEach(() => {
  jest.clearAllMocks();
  mockGenerateGoodwillLetterBody.mockResolvedValue(GENERATED_BODY);
});

// ============================================================================
// HELPERS
// ============================================================================

const defaultUser = {
  name: "John Doe",
  address: "123 Main St",
  city: "Springfield",
  state: "IL",
  zip: "62701",
  email: "john@example.com",
};

const minimalUser = {
  name: "Jane Smith",
};

// ============================================================================
// TESTS
// ============================================================================

describe("NegotiationService", () => {
  // --------------------------------------------------------------------------
  // generateGoodwillLetter
  // --------------------------------------------------------------------------

  describe("generateGoodwillLetter", () => {
    const request = {
      sender: {
        fullName: "John Doe",
        address: "123 Main St\nSpringfield, IL 62701",
      },
      creditorName: "Chase Bank",
      latePaymentDate: "2024-06-15",
      letterDate: "2026-10-23",
      reason: "Medical emergency",
      accountLast4: "4821",
    };

    it("sets the model's body inside a letter addressed and signed by the user", async () => {
      const letter = await negotiationService.generateGoodwillLetter(request);

      expect(
        letter.startsWith(
          "John Doe\n123 Main St\nSpringfield, IL 62701\n\nOctober 23, 2026",
        ),
      ).toBe(true);
      expect(letter).toContain("account ending in 4821");
      expect(letter).toContain(GENERATED_BODY);
      expect(letter.endsWith("Sincerely,\n\nJohn Doe")).toBe(true);
    });

    it("gives the model the creditor, the date and the reason, and nothing that identifies the user", async () => {
      await negotiationService.generateGoodwillLetter(request);

      const [input] = mockGenerateGoodwillLetterBody.mock.calls[0];
      expect(input).toEqual({
        creditorName: "Chase Bank",
        // Not the day before. A calendar date is UTC midnight, and formatting
        // it in local time west of UTC cites a late payment on another day.
        latePaymentDate: "June 15, 2024",
        reason: "Medical emergency",
      });
    });

    it("passes on what the customer said about their history, in words", async () => {
      await negotiationService.generateGoodwillLetter({
        ...request,
        circumstances: "I was in hospital for three weeks.",
        customerFor: "5+",
        otherLatePayments: "none",
      });

      const [input] = mockGenerateGoodwillLetterBody.mock.calls[0];
      expect(input).toEqual(
        expect.objectContaining({
          circumstances: "I was in hospital for three weeks.",
          customerFor: "more than 5 years",
          otherLatePayments: "none",
        }),
      );
    });

    it.each([
      ["<1", "less than a year"],
      ["1-2", "1 to 2 years"],
      ["3-5", "3 to 5 years"],
    ] as const)("words a customer of %s as %s", async (customerFor, words) => {
      await negotiationService.generateGoodwillLetter({ ...request, customerFor });

      const [input] = mockGenerateGoodwillLetterBody.mock.calls[0];
      expect(input.customerFor).toBe(words);
    });

    it.each([
      ["1-2", "one or two"],
      ["3-5", "three to five"],
      ["6+", "six or more"],
    ] as const)("words %s other late payments as %s", async (otherLatePayments, words) => {
      await negotiationService.generateGoodwillLetter({ ...request, otherLatePayments });

      const [input] = mockGenerateGoodwillLetterBody.mock.calls[0];
      expect(input.otherLatePayments).toBe(words);
    });

    it("refuses a body the model filled with a placeholder", async () => {
      // The route saves what comes back and answers 201: a "[Your Name]" here
      // would be mailed to the creditor exactly as written.
      mockGenerateGoodwillLetterBody.mockResolvedValue(
        `${GENERATED_BODY}\n\n[Your Name]`,
      );

      await expect(
        negotiationService.generateGoodwillLetter(request),
      ).rejects.toThrow(/placeholder/);
    });

    it("fails rather than returning a letter when generation fails", async () => {
      mockGenerateGoodwillLetterBody.mockRejectedValue(new Error("model down"));

      await expect(
        negotiationService.generateGoodwillLetter(request),
      ).rejects.toThrow("model down");
    });
  });

  // --------------------------------------------------------------------------
  // generateNegotiationScript
  // --------------------------------------------------------------------------

  describe("generateNegotiationScript", () => {
    it("should generate phone, email, and letter scripts", async () => {
      const result = await negotiationService.generateNegotiationScript(
        "col-123",
        "ABC Collections",
        "Original Bank",
        5000,
        4500,
        defaultUser,
      );

      expect(result).toBeDefined();
      expect(result.phoneScript).toBeDefined();
      expect(result.emailScript).toBeDefined();
      expect(result.letterScript).toBeDefined();
    });

    it("should include settlement amount in scripts", async () => {
      const result = await negotiationService.generateNegotiationScript(
        "col-123",
        "ABC Collections",
        "Original Bank",
        5000,
        4500,
        defaultUser,
      );

      // 40% of 4500 = 1800, formatted as 1800.00
      const scripts =
        result.phoneScript + result.emailScript + result.letterScript;
      expect(scripts).toContain("1800.00");
    });

    it("should include collection agency name", async () => {
      const result = await negotiationService.generateNegotiationScript(
        "col-123",
        "UniqueAgency999",
        "Original Bank",
        5000,
        4500,
        defaultUser,
      );

      const scripts =
        result.phoneScript + result.emailScript + result.letterScript;
      expect(scripts).toContain("UniqueAgency999");
    });

    it("should include user info in scripts", async () => {
      const result = await negotiationService.generateNegotiationScript(
        "col-123",
        "ABC Collections",
        "Original Bank",
        5000,
        4500,
        defaultUser,
      );

      const scripts =
        result.phoneScript + result.emailScript + result.letterScript;
      expect(scripts).toContain("John Doe");
    });

    it("should work with minimal user info", async () => {
      const result = await negotiationService.generateNegotiationScript(
        "col-123",
        "ABC Collections",
        "Original Bank",
        5000,
        4500,
        minimalUser,
      );

      expect(result.phoneScript).toBeDefined();
      expect(result.phoneScript.length).toBeGreaterThan(0);
    });

    it("should include original creditor in scripts", async () => {
      const result = await negotiationService.generateNegotiationScript(
        "col-123",
        "ABC Collections",
        "SpecialOriginalBank",
        5000,
        4500,
        defaultUser,
      );

      const scripts =
        result.phoneScript + result.emailScript + result.letterScript;
      expect(scripts).toContain("SpecialOriginalBank");
    });
  });

  // --------------------------------------------------------------------------
  // calculateSettlement
  // --------------------------------------------------------------------------

  describe("calculateSettlement", () => {
    it("should calculate settlement at default 40%", () => {
      const result = negotiationService.calculateSettlement(10000);
      expect(result.settlementAmount).toBe(4000);
      expect(result.percentage).toBe(40);
      expect(result.savings).toBe(6000);
    });

    it("should calculate settlement at custom percentage", () => {
      const result = negotiationService.calculateSettlement(10000, 25);
      expect(result.settlementAmount).toBe(2500);
      expect(result.percentage).toBe(25);
      expect(result.savings).toBe(7500);
    });

    it("should handle zero balance", () => {
      const result = negotiationService.calculateSettlement(0);
      expect(result.settlementAmount).toBe(0);
      expect(result.savings).toBe(0);
    });

    it("should handle 100% percentage", () => {
      const result = negotiationService.calculateSettlement(5000, 100);
      expect(result.settlementAmount).toBe(5000);
      expect(result.savings).toBe(0);
    });

    it("should use Math.round for small balances", () => {
      // Math.round(1 * 0.5) = Math.round(0.5) = 1
      const result = negotiationService.calculateSettlement(1, 50);
      expect(result.settlementAmount).toBe(Math.round(1 * (50 / 100)));
      expect(result.savings).toBe(1 - Math.round(1 * (50 / 100)));
    });

    it("should handle large balances", () => {
      const result = negotiationService.calculateSettlement(1000000, 30);
      expect(result.settlementAmount).toBe(300000);
      expect(result.savings).toBe(700000);
    });
  });

  // --------------------------------------------------------------------------
  // generatePayForDeleteAgreement
  // --------------------------------------------------------------------------

  describe("generatePayForDeleteAgreement", () => {
    it("should generate a pay-for-delete agreement", async () => {
      const result = await negotiationService.generatePayForDeleteAgreement(
        "ABC Collections",
        "ACC-12345",
        2000,
        defaultUser,
      );

      expect(result).toBeDefined();
      expect(typeof result).toBe("string");
      expect(result.length).toBeGreaterThan(100);
    });

    it("should include collection agency name", async () => {
      const result = await negotiationService.generatePayForDeleteAgreement(
        "UniqueAgency456",
        "ACC-12345",
        2000,
        defaultUser,
      );

      expect(result).toContain("UniqueAgency456");
    });

    it("should include account number", async () => {
      const result = await negotiationService.generatePayForDeleteAgreement(
        "ABC Collections",
        "UNIQUE-ACC-789",
        2000,
        defaultUser,
      );

      expect(result).toContain("UNIQUE-ACC-789");
    });

    it("should include settlement amount formatted with toFixed(2)", async () => {
      const result = await negotiationService.generatePayForDeleteAgreement(
        "ABC Collections",
        "ACC-12345",
        2500,
        defaultUser,
      );

      expect(result).toContain("2500.00");
    });

    it("should include user name", async () => {
      const result = await negotiationService.generatePayForDeleteAgreement(
        "ABC Collections",
        "ACC-12345",
        2000,
        defaultUser,
      );

      expect(result).toContain("John Doe");
    });

    it("should work with minimal user info", async () => {
      const result = await negotiationService.generatePayForDeleteAgreement(
        "ABC Collections",
        "ACC-12345",
        2000,
        minimalUser,
      );

      expect(result).toBeDefined();
      expect(result).toContain("Jane Smith");
    });
  });

  // --------------------------------------------------------------------------
  // generateValidationLetter
  // --------------------------------------------------------------------------

  describe("generateValidationLetter", () => {
    it("should generate a validation letter", async () => {
      const result = await negotiationService.generateValidationLetter(
        "ABC Collections",
        "ACC-12345",
        defaultUser,
      );

      expect(result).toBeDefined();
      expect(result.letter).toBeDefined();
      expect(typeof result.letter).toBe("string");
      expect(result.letter.length).toBeGreaterThan(100);
    });

    it("should include FDCPA references", async () => {
      const result = await negotiationService.generateValidationLetter(
        "ABC Collections",
        "ACC-12345",
        defaultUser,
      );

      // FDCPA or Fair Debt Collection Practices Act
      const letter = result.letter.toLowerCase();
      expect(
        letter.includes("fdcpa") ||
          letter.includes("fair debt collection") ||
          letter.includes("validation"),
      ).toBe(true);
    });

    it("should include collection agency name", async () => {
      const result = await negotiationService.generateValidationLetter(
        "UniqueCollectorXYZ",
        "ACC-12345",
        defaultUser,
      );

      expect(result.letter).toContain("UniqueCollectorXYZ");
    });

    it("should include tips", async () => {
      const result = await negotiationService.generateValidationLetter(
        "ABC Collections",
        "ACC-12345",
        defaultUser,
      );

      expect(result.tips).toBeDefined();
      expect(Array.isArray(result.tips)).toBe(true);
      expect(result.tips.length).toBeGreaterThan(0);
    });

    it("should set followUpDate approximately 30 days from now", async () => {
      const result = await negotiationService.generateValidationLetter(
        "ABC Collections",
        "ACC-12345",
        defaultUser,
      );

      expect(result.followUpDate).toBeDefined();
      const now = new Date();
      const followUp = new Date(result.followUpDate!);
      const diffDays = Math.round(
        (followUp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      );
      expect(diffDays).toBeGreaterThanOrEqual(28);
      expect(diffDays).toBeLessThanOrEqual(32);
    });

    it("should work with minimal user info", async () => {
      const result = await negotiationService.generateValidationLetter(
        "ABC Collections",
        "ACC-12345",
        minimalUser,
      );

      expect(result.letter).toBeDefined();
      expect(result.letter).toContain("Jane Smith");
    });
  });
});
