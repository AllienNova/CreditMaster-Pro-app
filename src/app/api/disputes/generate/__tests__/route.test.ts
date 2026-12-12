/**
 * @jest-environment node
 *
 * Integration tests for POST /api/disputes/generate
 * Covers: (a) unauthenticated → 401, (b) a body that is not a JSON object → 400,
 * (c) ai mode (ADR-0019): the request contract, the profile identity (422),
 *     credits after both (402), the body check, the compliance review of the
 *     body, the composed letter,
 * (d) template mode (ADR-0020): the declared inputs and the bureau (400), an
 *     unknown template (404), the profile (422), the frame filled from the
 *     profile, the date and the address module; no model, no credits,
 * (e) strategy mode (ADR-0020): the declared inputs and recipient (400), the
 *     profile (422), identifying text (400), credits after all three (402), the
 *     body check, the letter to a bureau or to a company; one letter, one price,
 * (f) a failure → 500 that names no internal detail.
 * In no mode does generating a letter file a dispute. Until 2026-10-23 every
 * mode saved one, as Experian when the caller named no bureau, so the dispute
 * form's generate-then-submit filed two disputes, the first on the wrong
 * bureau. The dispute is created where the user chooses to save it:
 * POST /api/disputes.
 * Until 2026-10-24 ai mode took the caller's `userInfo` (name, address,
 * account number) and sent it to the model with a request for the whole
 * letter; it now signs from the profile and asks the model for the body only.
 * Strategy mode did the same with `YOUR_NAME` and `YOUR_ADDRESS`, filled only
 * the first `{KEY}` of each, recommended strategies from a `scenario` no client
 * sent, and priced `allBureaus` letters it still wrote once.
 * GET handler → 200 with API docs.
 */

import { NextRequest } from "next/server";

// ── Shared mocks — must be defined before jest.mock factories ─────────────────
const mockValidateFromHeaders = jest.fn();
const mockResolveRoleFromDb = jest.fn();
const mockGenerateBody = jest.fn();
const mockGenerateStrategyBody = jest.fn();
const mockReviewCompliance = jest.fn();
const mockCheckCredits = jest.fn();
const mockDeductCredits = jest.fn();
const mockCreateDispute = jest.fn();
const mockLoadIdentity = jest.fn();

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: (...args: unknown[]) =>
      mockValidateFromHeaders(...args),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: (...args: unknown[]) => mockResolveRoleFromDb(...args),
}));

jest.mock("@/lib/ai-orchestrator", () => ({
  getAIOrchestrator: () => ({
    generateDisputeLetterBody: (...args: unknown[]) => mockGenerateBody(...args),
    generateStrategyLetterBody: (...args: unknown[]) => mockGenerateStrategyBody(...args),
    reviewCompliance: (...args: unknown[]) => mockReviewCompliance(...args),
  }),
}));

jest.mock("@/lib/credits", () => ({
  creditService: {
    checkSufficientCredits: (...args: unknown[]) => mockCheckCredits(...args),
    deductCredits: (...args: unknown[]) => mockDeductCredits(...args),
  },
  CREDIT_COSTS: {
    dispute_letter_single: 50,
    dispute_letter_all: 150,
  },
}));

jest.mock("@/lib/credit-repair/mailing-identity", () => ({
  loadMailingIdentity: (...args: unknown[]) => mockLoadIdentity(...args),
}));

// Kept so a regression that files a dispute while generating is caught.
jest.mock("@/lib/disputes/dispute-service-db", () => ({
  disputeServiceDB: {
    createDispute: (...args: unknown[]) => mockCreateDispute(...args),
  },
}));

import { POST, GET } from "../route";
import { ALL_DISPUTE_TEMPLATES } from "@/lib/prompts/dispute-templates";
import type { LetterInput } from "@/lib/letters/letter-inputs";

// Suppress expected console noise from the failure paths these tests exercise
// (a credit deduction that throws, an orchestrator that throws).
const originalConsoleError = console.error;
beforeAll(() => {
  console.error = jest.fn();
});
afterAll(() => {
  console.error = originalConsoleError;
});

const fakeUser = { id: "user-dispute-1", email: "user@example.com" };

const IDENTITY = {
  fullName: "Quinn Example",
  address: "1 Test Lane\nTestville, TX 75001",
};
const BODY =
  "I dispute the late payment Capital One reports; it was paid on time.\n\n" +
  "Please reinvestigate it under Section 611 of the Fair Credit Reporting Act.";

function makeRequest(body: unknown): NextRequest {
  const url = "http://localhost:3000/api/disputes/generate";
  return {
    url,
    method: "POST",
    headers: new Headers(),
    nextUrl: new URL(url),
    json: () => Promise.resolve(body),
  } as unknown as NextRequest;
}

function unreadableRequest(): NextRequest {
  const request = makeRequest(undefined) as unknown as Record<string, unknown>;
  request.json = () => Promise.reject(new SyntaxError("Unexpected token < in JSON"));
  return request as unknown as NextRequest;
}

function aiRequest(overrides: Record<string, unknown> = {}): NextRequest {
  return makeRequest({
    mode: "ai",
    bureau: "equifax",
    itemType: "Credit Card",
    itemDescription: "Capital One, 30 days late, balance $1,200.55",
    reason: "I paid on time",
    letterDate: "2026-10-24",
    ...overrides,
  });
}

function letterFrom(json: { data: { disputeLetter: string } }) {
  return json.data.disputeLetter;
}

describe("POST /api/disputes/generate", () => {
  beforeEach(() => {
    // Only the clock is faked: the route's I/O runs on real promises and timers.
    jest.useFakeTimers({
      now: new Date("2026-10-24T12:00:00Z"),
      doNotFake: [
        "nextTick", "queueMicrotask", "setImmediate", "clearImmediate",
        "setTimeout", "clearTimeout", "setInterval", "clearInterval",
        "requestAnimationFrame", "cancelAnimationFrame",
      ],
    });
    mockValidateFromHeaders.mockResolvedValue({ valid: true, user: fakeUser });
    mockResolveRoleFromDb.mockResolvedValue("user");
    mockCheckCredits.mockResolvedValue(true);
    mockDeductCredits.mockResolvedValue(undefined);
    mockGenerateBody.mockResolvedValue({ body: BODY, model: "vendor/letter-model" });
    mockGenerateStrategyBody.mockResolvedValue({ body: BODY, model: "vendor/letter-model" });
    mockReviewCompliance.mockResolvedValue({ passed: true });
    mockCreateDispute.mockResolvedValue({ id: "saved-dispute-id" });
    mockLoadIdentity.mockResolvedValue({ complete: true, identity: IDENTITY });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // ── (a) Unauthenticated → 401 ─────────────────────────────────────────────
  describe("negative-auth", () => {
    it("returns 401 when user is not authenticated", async () => {
      mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
      const res = await POST(aiRequest());
      expect(res.status).toBe(401);
      expect(mockGenerateBody).not.toHaveBeenCalled();
    });
  });

  // ── (b) The body ──────────────────────────────────────────────────────────
  it("refuses a body that is not JSON", async () => {
    const res = await POST(unreadableRequest());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ success: false, error: "Request body must be JSON" });
  });

  it.each([["null", null], ["an array", []], ["a string", "ai"]])(
    "refuses a JSON body that is %s",
    async (_label, body) => {
      const res = await POST(makeRequest(body));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("Request body must be a JSON object");
    },
  );

  // ── (c) AI mode (ADR-0019) ────────────────────────────────────────────────
  describe("ai mode", () => {
    it("writes the body from the dispute alone and signs the letter from the profile", async () => {
      const res = await POST(aiRequest());
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(mockLoadIdentity).toHaveBeenCalledWith(fakeUser.id);
      expect(mockGenerateBody).toHaveBeenCalledWith({
        bureauName: "Equifax",
        itemDescription: "Capital One, 30 days late, balance $1,200.55",
        itemType: "Credit Card",
        reason: "I paid on time",
        additionalContext: undefined,
      });
      expect(letterFrom(json)).toBe(
        [
          "Quinn Example\n1 Test Lane\nTestville, TX 75001",
          "October 24, 2026",
          "Equifax Information Services LLC\nP.O. Box 740256\nAtlanta, GA 30374",
          "Re: Request for reinvestigation of disputed information",
          "To whom it may concern:",
          BODY,
          "Sincerely,\n\nQuinn Example",
        ].join("\n\n"),
      );
      expect(json.data.mode).toBe("ai");
      // The model that wrote the body, as the orchestrator reports it.
      expect(json.data.model).toBe("vendor/letter-model");
    });

    it("passes on the consumer's further words", async () => {
      await POST(aiRequest({ additionalContext: "The payment cleared on March 3." }));

      expect(mockGenerateBody).toHaveBeenCalledWith(
        expect.objectContaining({ additionalContext: "The payment cleared on March 3." }),
      );
    });

    it("names only the last four account digits, in the letter and never to the model", async () => {
      const res = await POST(aiRequest({ accountNumber: " 7319-0042-5566-4821 " }));
      const json = await res.json();

      expect(letterFrom(json)).toContain(
        "Re: Request for reinvestigation of disputed information, account ending in 4821",
      );
      expect(letterFrom(json)).not.toContain("7319");
      const sent = JSON.stringify(mockGenerateBody.mock.calls[0][0]);
      expect(sent).not.toMatch(/4821|7319|Quinn|Test Lane|75001/);
    });

    it("refuses an account number without four digits, before anything else", async () => {
      const res = await POST(aiRequest({ accountNumber: "48a" }));

      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("Enter the last four digits of the account number");
      expect(mockLoadIdentity).not.toHaveBeenCalled();
      expect(mockGenerateBody).not.toHaveBeenCalled();
    });

    it("dates the letter by the user's own day", async () => {
      // 12:00 UTC on the 24th is already the 25th from UTC+12 on.
      const res = await POST(aiRequest({ letterDate: "2026-10-25" }));

      expect(letterFrom(await res.json())).toContain("\n\nOctober 25, 2026\n\n");
    });

    it("dates the letter today in UTC when the caller gives no date", async () => {
      const res = await POST(aiRequest({ letterDate: undefined }));

      expect(letterFrom(await res.json())).toContain("\n\nOctober 24, 2026\n\n");
    });

    it.each([
      ["a date that is not today anywhere", { letterDate: "2026-10-26" }, "letterDate must be today's date where you are, as YYYY-MM-DD"],
      ["a date in another format", { letterDate: "24/10/2026" }, "letterDate must be today's date where you are, as YYYY-MM-DD"],
      ["no bureau", { bureau: undefined }, "bureau must be experian, equifax or transunion"],
      ["a bureau that is not one of the three", { bureau: "innovis" }, "bureau must be experian, equifax or transunion"],
      ["no item description", { itemDescription: undefined }, "itemDescription is required"],
      ["a blank item description", { itemDescription: "   " }, "itemDescription is required"],
      ["an item description over 1000 characters", { itemDescription: "x".repeat(1001) }, "itemDescription must be 1000 characters or fewer"],
      ["no reason", { reason: undefined }, "reason is required"],
      ["a blank reason", { reason: " " }, "reason is required"],
      ["a reason over 2000 characters", { reason: "x".repeat(2001) }, "reason must be 2000 characters or fewer"],
      ["an item type that is not text", { itemType: 7 }, "itemType must be text"],
      ["an item type over 60 characters", { itemType: "x".repeat(61) }, "itemType must be 60 characters or fewer"],
      ["more context over 2000 characters", { additionalContext: "x".repeat(2001) }, "additionalContext must be 2000 characters or fewer"],
      ["an account number that is not text", { accountNumber: 4821 }, "accountNumber must be text"],
      ["a letter date that is not text", { letterDate: 20261024 }, "letterDate must be a date as YYYY-MM-DD"],
      ["a compliance flag that is not true or false", { reviewCompliance: "yes" }, "reviewCompliance must be true or false"],
    ])("refuses %s with 400, before the profile, credits or the model", async (_label, overrides, error) => {
      const res = await POST(aiRequest(overrides));

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ success: false, error });
      expect(mockLoadIdentity).not.toHaveBeenCalled();
      expect(mockCheckCredits).not.toHaveBeenCalled();
      expect(mockGenerateBody).not.toHaveBeenCalled();
    });

    it("accepts every field at its longest", async () => {
      const res = await POST(
        aiRequest({
          itemDescription: "x".repeat(1000),
          itemType: "x".repeat(60),
          reason: "x".repeat(2000),
          additionalContext: "x".repeat(2000),
        }),
      );

      expect(res.status).toBe(200);
      expect(mockGenerateBody).toHaveBeenCalledTimes(1);
    });

    it("refuses the old request shape instead of half-reading it", async () => {
      const res = await POST(makeRequest({
        mode: "ai",
        creditReport: "late payment",
        disputeReason: "Payment was on time",
        userInfo: { name: "Jane Doe", address: "123 Main St" },
      }));

      expect(res.status).toBe(400);
      expect(mockGenerateBody).not.toHaveBeenCalled();
    });

    it("refuses a profile that cannot sign the letter, before credits or the model", async () => {
      mockLoadIdentity.mockResolvedValue({ complete: false, missing: ["full_name", "address"] });

      const res = await POST(aiRequest());

      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({
        success: false,
        error:
          "A dispute letter is signed with your full name and carries your address as its return address. Add your full name and address in Settings → Profile.",
        reason: "profile_incomplete",
        missing: ["full_name", "address"],
      });
      expect(mockCheckCredits).not.toHaveBeenCalled();
      expect(mockGenerateBody).not.toHaveBeenCalled();
    });

    it("names the one field a profile lacks", async () => {
      mockLoadIdentity.mockResolvedValue({ complete: false, missing: ["address"] });

      const res = await POST(aiRequest());

      expect((await res.json()).error).toMatch(/Add your address in Settings → Profile\.$/);
    });

    // The model is told nothing that identifies the consumer or the account,
    // including in their own words (ADR-0019).
    it.each([
      ["itemDescription", "Capital One account 73190042556", "The item description contains a long number"],
      ["itemType", "Card billed to 1 Test Lane", "The item type contains your address"],
      ["reason", "Quinn Example never opened it", "The reason contains your name"],
      ["additionalContext", "Write to me at quinn@example.com", "The extra context contains a long number"],
    ])("refuses %s that identifies the consumer, before credits or the model", async (field, value, start) => {
      const res = await POST(aiRequest({ [field]: value }));
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error).toMatch(new RegExp(`^${start}\\b.*Take it out:`));
      expect(mockCheckCredits).not.toHaveBeenCalled();
      expect(mockGenerateBody).not.toHaveBeenCalled();
    });

    it("answers 500 without the database's words when the profile cannot be read", async () => {
      mockLoadIdentity.mockRejectedValue(new Error("Failed to read the profile: relation does not exist"));

      const res = await POST(aiRequest());

      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ success: false, error: "Failed to generate dispute letter" });
      expect(mockGenerateBody).not.toHaveBeenCalled();
    });

    it("asks for payment only once the letter can be written, and writes none without it", async () => {
      mockCheckCredits.mockResolvedValue(false);

      const res = await POST(aiRequest());

      expect(res.status).toBe(402);
      expect(await res.json()).toEqual({
        success: false,
        error: "Insufficient credits",
        code: "INSUFFICIENT_CREDITS",
        required: 50,
        action: "dispute_letter_single",
      });
      expect(mockLoadIdentity).toHaveBeenCalled();
      expect(mockGenerateBody).not.toHaveBeenCalled();
    });

    it("charges one letter for a letter to one bureau, with no free text in the ledger", async () => {
      // ai is the default mode; allBureaus no longer prices an ai letter.
      const res = await POST(makeRequest({
        bureau: "experian",
        itemDescription: "Lakeside Lending, 60 days late",
        reason: "Never late",
        allBureaus: true,
      }));

      expect(res.status).toBe(200);
      expect(mockCheckCredits).toHaveBeenCalledWith(fakeUser.id, 50);
      expect(mockDeductCredits).toHaveBeenCalledWith(fakeUser.id, "dispute_letter_single", {
        mode: "ai",
        bureau: "experian",
      });
    });

    it("refuses a body the model framed itself, and charges nothing", async () => {
      mockGenerateBody.mockResolvedValue({
        body: `${BODY}\n\n[Your Name]`,
        model: "vendor/letter-model",
      });

      const res = await POST(aiRequest());

      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ success: false, error: "Failed to generate dispute letter" });
      expect(mockDeductCredits).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalledWith(
        "Dispute generation error:",
        expect.objectContaining({
          message: "The generated dispute letter was not usable: it contains a placeholder",
        }),
      );
    });

    it("reviews the body for compliance, never the letter that carries the identity", async () => {
      const res = await POST(aiRequest({ reviewCompliance: true }));
      const json = await res.json();

      expect(mockReviewCompliance).toHaveBeenCalledWith(BODY, "dispute_letter");
      expect(json.data.complianceReview).toEqual({ passed: true });
    });

    it("does not review when the caller does not ask", async () => {
      const res = await POST(aiRequest());

      expect(mockReviewCompliance).not.toHaveBeenCalled();
      expect((await res.json()).data.complianceReview).toBeUndefined();
    });

    it("still answers the letter when the credit deduction throws", async () => {
      mockDeductCredits.mockRejectedValue(new Error("ledger write failed"));

      const res = await POST(aiRequest());

      expect(res.status).toBe(200);
      expect(mockDeductCredits).toHaveBeenCalledTimes(1);
    });

    it("answers 500 without the model's words when generation fails", async () => {
      mockGenerateBody.mockRejectedValue(new Error("AIML API unavailable"));

      const res = await POST(aiRequest());

      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ success: false, error: "Failed to generate dispute letter" });
    });

    it("a generated letter is not a filed dispute", async () => {
      const res = await POST(aiRequest());
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(mockCreateDispute).not.toHaveBeenCalled();
      expect(json.data).not.toHaveProperty("disputeId");
      expect(json.data).not.toHaveProperty("persistenceWarning");
    });
  });

  // ── (d) Template mode (ADR-0020) ───────────────────────────────────────────
  // The real catalogue: the route fills the frame from the profile, the user's
  // day and the address module, the inputs from the request, and calls no model.
  describe("template mode", () => {
    const INQUIRY_INPUTS = { CREDITOR_NAME: "Northwind Auto Finance", INQUIRY_DATE: "March 3, 2026" };

    function inquiryRequest(overrides: Record<string, unknown> = {}) {
      return makeRequest({
        mode: "template",
        templateId: "unauthorized_hard_inquiry",
        bureau: "experian",
        variables: INQUIRY_INPUTS,
        letterDate: "2026-10-24",
        ...overrides,
      });
    }

    function nothingAsked() {
      expect(mockGenerateBody).not.toHaveBeenCalled();
      expect(mockGenerateStrategyBody).not.toHaveBeenCalled();
      expect(mockReviewCompliance).not.toHaveBeenCalled();
      expect(mockCheckCredits).not.toHaveBeenCalled();
      expect(mockDeductCredits).not.toHaveBeenCalled();
    }

    it("signs, dates and addresses the letter from the profile, the day and the bureau, and fills its inputs", async () => {
      const res = await POST(inquiryRequest());
      const json = await res.json();

      expect(res.status).toBe(200);
      const letter = json.data.disputeLetter as string;
      expect(
        letter.startsWith(
          "Quinn Example\n1 Test Lane\nTestville, TX 75001\nOctober 24, 2026\n\n" +
            "Experian\nP.O. Box 4500\nAllen, TX 75013\n\nRe: Dispute of Unauthorized Hard Inquiry\n\n",
        ),
      ).toBe(true);
      expect(letter).toContain("• Inquiry Date: March 3, 2026\n• Creditor Name: Northwind Auto Finance");
      expect(letter).toContain("Sincerely,\n\nQuinn Example\n\nEnclosures:");
      expect(letter).not.toMatch(/\[[A-Z0-9_]+\]/);
      expect(json.data).toEqual(
        expect.objectContaining({
          mode: "template",
          template: { id: "unauthorized_hard_inquiry", name: expect.any(String) },
        }),
      );
      expect(mockLoadIdentity).toHaveBeenCalledWith(fakeUser.id);
      nothingAsked();
    });

    it("prints the last four digits of the Social Security number only when the user gives them", async () => {
      const without = await (await POST(inquiryRequest())).json();
      const given = await (
        await POST(inquiryRequest({ variables: { ...INQUIRY_INPUTS, SSN_LAST_4: "0042" } }))
      ).json();

      expect(without.data.disputeLetter).not.toContain("Social Security Number");
      expect(given.data.disputeLetter).toContain("Social Security Number: XXX-XX-0042\n");
    });

    it("names the account by its last four digits only, and leaves the line out without them", async () => {
      const request = (accountNumber?: string) =>
        inquiryRequest({
          templateId: "obsolete_debt",
          accountNumber,
          variables: {
            CREDITOR_NAME: "Midland Credit Management",
            ORIGINAL_CREDITOR: "Capital One",
            DOFD_DATE: "June 2017",
            CURRENT_AGE_YEARS: "9",
          },
        });

      const given = (await (await POST(request("7319-0042-5566-4821"))).json()).data.disputeLetter as string;
      const without = (await (await POST(request())).json()).data.disputeLetter as string;

      expect(given).toContain("Account: Midland Credit Management\nAccount number ending in: 4821\n");
      expect(given).toContain("• Account number ending in: 4821\n");
      expect(given).not.toContain("7319");
      expect(without).not.toContain("Account number ending in");
      expect(without).toContain("Account: Midland Credit Management\n");
    });

    it.each([
      ["no templateId", { templateId: undefined }, "templateId is required"],
      ["no inputs", { variables: undefined }, "CREDITOR_NAME is required"],
      ["an input the template does not declare", { variables: { ...INQUIRY_INPUTS, YOUR_NAME: "Someone Else" } }, "YOUR_NAME is not an input of this letter"],
      ["a required input left out", { variables: { CREDITOR_NAME: "Northwind Auto Finance" } }, "INQUIRY_DATE is required"],
      ["no bureau", { bureau: undefined }, "bureau is required: the letter goes to the bureau's dispute address"],
      ["a bureau that is not one", { bureau: "acme" }, "bureau must be experian, equifax or transunion"],
      ["a date that is not today anywhere", { letterDate: "2026-10-30" }, "letterDate must be today's date where you are, as YYYY-MM-DD"],
      ["fewer than four account digits", { accountNumber: "48" }, "Enter the last four digits of the account number"],
    ])("refuses %s before reading the profile", async (_label, change, error) => {
      const res = await POST(inquiryRequest(change));

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ success: false, error });
      expect(mockLoadIdentity).not.toHaveBeenCalled();
      nothingAsked();
    });

    it("answers 404 for a template that does not exist", async () => {
      const res = await POST(inquiryRequest({ templateId: "does-not-exist" }));

      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ success: false, error: "Template not found: does-not-exist" });
    });

    it("asks for the profile's missing parts before writing anything", async () => {
      mockLoadIdentity.mockResolvedValueOnce({ complete: false, missing: ["address"] });

      const res = await POST(inquiryRequest());

      expect(res.status).toBe(422);
      expect(await res.json()).toEqual(
        expect.objectContaining({ success: false, reason: "profile_incomplete", missing: ["address"] }),
      );
    });

    // Every template through the request path: each marker it holds is filled
    // wherever it appears, and a line whose input is left blank is left out.
    describe.each(ALL_DISPUTE_TEMPLATES.map((t) => [t.id, t] as const))("the %s template", (templateId, template) => {
      // Values no template's own text holds, so finding one finds the input.
      const sample = (input: LetterInput) =>
        input.key === "SSN_LAST_4" ? "0042" : input.maxLength >= 24 ? `${input.key} given` : "Zq";
      const pick = (inputs: LetterInput[]) => Object.fromEntries(inputs.map((input) => [input.key, sample(input)]));
      const optional = template.inputs.filter((input) => !input.required);

      async function letterFor(variables: Record<string, string>, accountNumber?: string) {
        const res = await POST(inquiryRequest({ templateId, variables, accountNumber }));
        expect(res.status).toBe(200);
        return (await res.json()).data.disputeLetter as string;
      }

      it("fills every marker from the inputs, the account's last four digits and the profile", async () => {
        const letter = await letterFor(pick(template.inputs), "5566-7319-8801-4821");

        expect(letter).not.toMatch(/\[[A-Z0-9_]+\]/);
        expect(letter).not.toContain("undefined");
        for (const input of template.inputs) expect(letter).toContain(sample(input));
        expect(letter.startsWith("Quinn Example\n1 Test Lane\nTestville, TX 75001\n")).toBe(true);
        expect(letter.includes("ending in: 4821")).toBe(template.template.includes("[ACCOUNT_LAST4]"));
        expect(letter).not.toContain("7319");
      });

      it("leaves out the lines of what was not given", async () => {
        const letter = await letterFor(pick(template.inputs.filter((input) => input.required)));

        expect(letter).not.toMatch(/\[[A-Z0-9_]+\]/);
        expect(letter).not.toContain("undefined");
        for (const input of optional) expect(letter).not.toContain(sample(input));
        expect(letter).not.toContain("ending in:");
      });
    });

    it("files no dispute", async () => {
      const res = await POST(inquiryRequest());
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(mockCreateDispute).not.toHaveBeenCalled();
      expect(json.data).not.toHaveProperty("disputeId");
    });
  });

  // ── (e) Strategy mode (ADR-0020) ───────────────────────────────────────────
  // The real catalogue: each strategy declares its recipient, reference line
  // and inputs, and the route reads nothing else.
  describe("strategy mode", () => {
    const MOV_INPUTS = {
      ORIGINAL_DISPUTE: "The Capital One late payment, disputed on 2026-08-01",
      BUREAU_RESPONSE: "Verified as accurate",
      RESPONSE_TIME: "45 days",
    };
    const DEBT_INPUTS = {
      COLLECTOR_NAME: "Midland Credit Management",
      ORIGINAL_CREDITOR: "Capital One",
      AMOUNT: "$1,200",
    };
    const COLLECTOR_ADDRESS = "PO Box 301030\nLos Angeles, CA 90030";

    function movRequest(overrides: Record<string, unknown> = {}) {
      return makeRequest({
        mode: "strategy",
        strategyId: "mov_challenge",
        bureau: "equifax",
        variables: MOV_INPUTS,
        letterDate: "2026-10-24",
        ...overrides,
      });
    }

    function debtRequest(overrides: Record<string, unknown> = {}) {
      return makeRequest({
        mode: "strategy",
        strategyId: "debt_validation",
        recipientAddress: COLLECTOR_ADDRESS,
        variables: DEBT_INPUTS,
        letterDate: "2026-10-24",
        ...overrides,
      });
    }

    function nothingSpent() {
      expect(mockCheckCredits).not.toHaveBeenCalled();
      expect(mockGenerateStrategyBody).not.toHaveBeenCalled();
      expect(mockDeductCredits).not.toHaveBeenCalled();
    }

    it("writes a bureau letter: the body from the declared inputs, the frame from the profile", async () => {
      const res = await POST(movRequest({ accountNumber: "****4821" }));
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(mockGenerateStrategyBody).toHaveBeenCalledWith({
        strategy: expect.objectContaining({ id: "mov_challenge" }),
        values: MOV_INPUTS,
        bureauName: "Equifax",
      });
      expect(json.data.disputeLetter).toBe(
        [
          "Quinn Example\n1 Test Lane\nTestville, TX 75001",
          "October 24, 2026",
          "Equifax Information Services LLC\nP.O. Box 740256\nAtlanta, GA 30374",
          "Re: Request for the method of verification, account ending in 4821",
          "To whom it may concern:",
          BODY,
          "Sincerely,\n\nQuinn Example",
        ].join("\n\n"),
      );
      expect(json.data).toEqual(
        expect.objectContaining({ mode: "strategy", model: "vendor/letter-model" }),
      );
      expect(json.data.strategy).toEqual(expect.objectContaining({ id: "mov_challenge" }));
    });

    it("writes a company letter to the company its input names, at the address the user gives", async () => {
      const res = await POST(debtRequest());
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(mockGenerateStrategyBody).toHaveBeenCalledWith({
        strategy: expect.objectContaining({ id: "debt_validation" }),
        values: DEBT_INPUTS,
      });
      const parts = json.data.disputeLetter.split("\n\n");
      expect(parts[2]).toBe(`Midland Credit Management\n${COLLECTOR_ADDRESS}`);
      expect(parts[3]).toBe("Re: Request for validation of debt");
    });

    it.each([
      ["no strategyId", { strategyId: undefined }, "strategyId is required"],
      ["no inputs", { variables: undefined }, "ORIGINAL_DISPUTE is required"],
      // Recommendations come from /api/disputes/recommend-strategy.
      ["a scenario in place of a strategyId", { strategyId: undefined, scenario: { disputeType: "late_payment" } }, "strategyId is required"],
      ["an input the strategy does not declare", { variables: { ...MOV_INPUTS, YOUR_NAME: "Quinn Example" } }, "YOUR_NAME is not an input of this letter"],
      ["a required input left out", { variables: { BUREAU_RESPONSE: "Verified", RESPONSE_TIME: "45 days" } }, "ORIGINAL_DISPUTE is required"],
      ["no bureau for a letter to a bureau", { bureau: undefined }, "bureau is required: this letter goes to a credit bureau"],
      ["a company address for a letter to a bureau", { recipientAddress: COLLECTOR_ADDRESS }, "recipientAddress is not read: this letter goes to the bureau's dispute address"],
      ["a date that is not today anywhere", { letterDate: "2026-10-30" }, "letterDate must be today's date where you are, as YYYY-MM-DD"],
      ["an account number without four digits", { accountNumber: "48" }, "Enter the last four digits of the account number"],
    ])("refuses %s, before credits or the model", async (_label, change, error) => {
      const res = await POST(movRequest(change));

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ success: false, error });
      nothingSpent();
    });

    it.each([
      ["no mailing address for a letter to a company", { recipientAddress: undefined }, "recipientAddress is required: the collection agency's mailing address"],
      ["a blank mailing address", { recipientAddress: "  " }, "recipientAddress is required: the collection agency's mailing address"],
      ["a bureau for a letter to a company", { bureau: "equifax" }, "bureau is not read: this letter goes to the collection agency"],
      ["a mailing address over 300 characters", { recipientAddress: "x".repeat(301) }, "recipientAddress must be 300 characters or fewer"],
    ])("refuses %s, before credits or the model", async (_label, change, error) => {
      const res = await POST(debtRequest(change));

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ success: false, error });
      nothingSpent();
    });

    it.each([
      ["left out", {}],
      ["left blank", { EVIDENCE_SUMMARY: "  " }],
    ])("writes a letter with an optional input %s, and does not give it to the model", async (_label, evidence) => {
      const inputs = { FURNISHER_NAME: "Capital One", DISPUTE_REASON: "The account was paid in full in 2025" };

      const res = await POST(
        makeRequest({
          mode: "strategy",
          strategyId: "furnisher_direct",
          recipientAddress: "PO Box 30285\nSalt Lake City, UT 84130",
          variables: { ...inputs, ...evidence },
          letterDate: "2026-10-24",
        }),
      );

      expect(res.status).toBe(200);
      expect(mockGenerateStrategyBody).toHaveBeenCalledWith({
        strategy: expect.objectContaining({ id: "furnisher_direct" }),
        values: inputs,
      });
      expect((await res.json()).data.disputeLetter.split("\n\n")[2]).toBe(
        "Capital One\nPO Box 30285\nSalt Lake City, UT 84130",
      );
    });

    it("answers 404 for a strategy that does not exist", async () => {
      const res = await POST(movRequest({ strategyId: "does-not-exist" }));

      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ success: false, error: "Strategy not found: does-not-exist" });
      nothingSpent();
    });

    it("refuses a profile that cannot sign the letter, before credits or the model", async () => {
      mockLoadIdentity.mockResolvedValue({ complete: false, missing: ["address"] });

      const res = await POST(movRequest());

      expect(res.status).toBe(422);
      expect(await res.json()).toEqual(
        expect.objectContaining({ reason: "profile_incomplete", missing: ["address"] }),
      );
      nothingSpent();
    });

    it("refuses an input that names the consumer, before credits or the model", async () => {
      const res = await POST(
        movRequest({ variables: { ...MOV_INPUTS, BUREAU_RESPONSE: "Sent to Quinn Example" } }),
      );

      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/^What the bureau answered contains your name\. Take it out:/);
      nothingSpent();
    });

    it("asks for payment only once the letter can be written, and writes none without it", async () => {
      mockCheckCredits.mockResolvedValue(false);

      const res = await POST(movRequest());

      expect(res.status).toBe(402);
      expect(mockCheckCredits).toHaveBeenCalledWith(fakeUser.id, 50);
      expect(mockGenerateStrategyBody).not.toHaveBeenCalled();
    });

    // One letter goes to one recipient; allBureaus is no longer read.
    it("charges one letter, with no free text in the ledger", async () => {
      await POST(movRequest({ allBureaus: true }));

      expect(mockCheckCredits).toHaveBeenCalledWith(fakeUser.id, 50);
      expect(mockDeductCredits).toHaveBeenCalledWith(fakeUser.id, "dispute_letter_single", {
        mode: "strategy",
        strategyId: "mov_challenge",
      });
    });

    it("refuses a body the model framed itself, and charges nothing", async () => {
      mockGenerateStrategyBody.mockResolvedValue({ body: `Dear Equifax,\n\n${BODY}`, model: "m" });

      const res = await POST(movRequest());

      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ success: false, error: "Failed to generate dispute letter" });
      expect(mockDeductCredits).not.toHaveBeenCalled();
    });

    it("still answers the letter when the credit deduction throws", async () => {
      mockDeductCredits.mockRejectedValue(new Error("ledger write failed"));

      const res = await POST(movRequest());

      expect(res.status).toBe(200);
      expect(mockDeductCredits).toHaveBeenCalledTimes(1);
    });

    it("a generated letter is not a filed dispute", async () => {
      const json = await (await POST(movRequest())).json();

      expect(mockCreateDispute).not.toHaveBeenCalled();
      expect(json.data).not.toHaveProperty("disputeId");
    });
  });
});

// ── GET → API docs ────────────────────────────────────────────────────────────
describe("GET /api/disputes/generate", () => {
  beforeEach(() => {
    mockValidateFromHeaders.mockResolvedValue({ valid: true, user: fakeUser });
    mockResolveRoleFromDb.mockResolvedValue("user");
  });

  it("returns 200 with API documentation describing the ai contract as built", async () => {
    const res = await GET(makeRequest({}));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.modes.ai.requiredFields).toEqual(["bureau", "itemDescription", "reason"]);
    expect(json.modes.ai.optionalFields).toEqual([
      "itemType",
      "accountNumber",
      "additionalContext",
      "letterDate",
      "reviewCompliance",
    ]);
    expect(json.modes.template).toBeDefined();
    expect(json.modes.strategy).toBeDefined();
  });

  it("returns 401 when not authenticated (negative-auth)", async () => {
    mockValidateFromHeaders.mockResolvedValue({ valid: false, user: null });
    const res = await GET(makeRequest({}));
    expect(res.status).toBe(401);
  });
});
