/**
 * @jest-environment node
 *
 * What leaves Fynvita when a dispute letter is written (ADR-0019).
 *
 * Only the edges are stood in for: sign-in, the credit ledger, the profile read,
 * and the AIML adapter, the HTTP client that hands `messages` to the external
 * model unchanged (src/lib/aiml-service.ts, `chat`). The route, the orchestrator
 * and the model router between them are the real code, so this reads exactly
 * what would be sent, including the compliance review's call.
 */

const mockChat = jest.fn();
jest.mock("@/lib/aiml-service", () => ({
  // A class, not a jest.fn(): this project resets mock implementations before
  // every test, which would leave the orchestrator holding an empty object.
  AIMLService: class {
    chat(...args: unknown[]) {
      return mockChat(...args);
    }
  },
}));

jest.mock("@/lib/auth/jwt-validation", () => ({
  jwtValidation: {
    validateFromHeaders: () =>
      Promise.resolve({ valid: true, user: { id: "user-boundary-1", email: "user@example.com" } }),
  },
}));
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: () => Promise.resolve("user"),
}));
const mockDeduct = jest.fn();
jest.mock("@/lib/credits", () => ({
  creditService: {
    checkSufficientCredits: () => Promise.resolve(true),
    deductCredits: (...args: unknown[]) => mockDeduct(...args),
  },
  CREDIT_COSTS: { dispute_letter_single: 50, dispute_letter_all: 150 },
}));
jest.mock("@/lib/credit-repair/mailing-identity", () => ({
  loadMailingIdentity: () =>
    Promise.resolve({
      complete: true,
      identity: {
        fullName: "Ada Q. Lovelace",
        address: "12 Analytical Row\nApt 3\nLondon, KY 40741",
      },
    }),
}));

import { NextRequest } from "next/server";
import { resetAIOrchestrator } from "@/lib/ai-orchestrator";
import { POST } from "../route";

const BODY =
  "I dispute the late payment Capital One reports; it was paid on time.\n\n" +
  "Please reinvestigate it under Section 611 of the Fair Credit Reporting Act.";
const REVIEW = { compliant: true, issues: [], recommendations: [], risk_level: "low" };

function request(body: Record<string, unknown>): NextRequest {
  const url = "http://localhost:3000/api/disputes/generate";
  return {
    url,
    method: "POST",
    headers: new Headers(),
    nextUrl: new URL(url),
    json: () => Promise.resolve(body),
  } as unknown as NextRequest;
}

beforeEach(() => {
  resetAIOrchestrator();
  mockChat
    .mockResolvedValueOnce({ choices: [{ message: { content: BODY } }] })
    .mockResolvedValueOnce({ choices: [{ message: { content: JSON.stringify(REVIEW) } }] });
});

it("sends the external model no name, no address, no account digits and no bureau address", async () => {
  const res = await POST(
    request({
      mode: "ai",
      bureau: "transunion",
      itemType: "Credit Card",
      itemDescription: "Capital One, 30 days late",
      reason: "It was paid on time",
      accountNumber: "7319-0042-5566-4821",
      reviewCompliance: true,
    }),
  );
  const json = await res.json();

  expect(res.status).toBe(200);
  // The body, then the compliance review of that body.
  expect(mockChat).toHaveBeenCalledTimes(2);
  const sent = JSON.stringify(mockChat.mock.calls);
  for (const notSent of [
    "Lovelace",
    "Analytical Row",
    "Apt 3",
    "London, KY",
    "40741",
    "7319",
    "4821",
    "P.O. Box 2000",
    "Chester, PA",
  ]) {
    expect(sent).not.toContain(notSent);
  }
  // What the body is written from.
  expect(sent).toContain("Write the body of a dispute letter to TransUnion.");
  expect(sent).toContain("Capital One, 30 days late");
  expect(sent).toContain("It was paid on time");

  // The letter the user mails carries every one of them, set by our code.
  const letter = json.data.disputeLetter as string;
  expect(letter.startsWith("Ada Q. Lovelace\n12 Analytical Row\nApt 3\nLondon, KY 40741")).toBe(true);
  expect(letter).toContain("TransUnion LLC\nConsumer Dispute Center\nP.O. Box 2000\nChester, PA 19016");
  expect(letter).toContain("account ending in 4821");
  expect(letter.endsWith("Sincerely,\n\nAda Q. Lovelace")).toBe(true);
  expect(json.data.complianceReview).toEqual(REVIEW);
  // The model the answer names is the one the body was asked of.
  expect(json.data.model).toBe(mockChat.mock.calls[0][0]);
});

it.each([
  ["their name, without the middle initial", "I am Ada Lovelace and never opened it"],
  ["their street address", "Statements went to 12 Analytical Row"],
  ["the account number", "Account 7319 0042 5566 is mine and was paid"],
  ["a local phone number", "Call me at 555-1234 about it"],
  ["their name with the surname first", "Lovelace, Ada never opened it"],
])("sends the external model nothing when the user's own words carry %s", async (_label, reason) => {
  const res = await POST(
    request({
      mode: "ai",
      bureau: "transunion",
      itemDescription: "Capital One, 30 days late",
      reason,
    }),
  );

  expect(res.status).toBe(400);
  expect(mockChat).not.toHaveBeenCalled();
});

// The orchestrator refuses an empty answer, so nothing is composed or charged.
it.each([
  ["nothing", ""],
  ["only white space", "   \n"],
])("charges nothing and answers 500 when the model writes %s", async (_label, content) => {
  mockChat.mockReset();
  mockChat.mockResolvedValueOnce({ choices: [{ message: { content } }] });

  const res = await POST(
    request({
      mode: "ai",
      bureau: "transunion",
      itemDescription: "Capital One, 30 days late",
      reason: "It was paid on time",
    }),
  );

  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({ success: false, error: "Failed to generate dispute letter" });
  expect(mockDeduct).not.toHaveBeenCalled();
});

// Strategy letters (ADR-0020): the model is given the strategy's guidance and
// the declared inputs, and nothing about the consumer, the account, or where
// the letter is mailed.
describe("strategy mode", () => {
  it("sends a letter to a company: no name, address, account digits or mailing address", async () => {
    const res = await POST(
      request({
        mode: "strategy",
        strategyId: "debt_validation",
        recipientAddress: "PO Box 301030\nLos Angeles, CA 90030",
        accountNumber: "7319-0042-5566-4821",
        variables: { COLLECTOR_NAME: "Midland Credit Management", ORIGINAL_CREDITOR: "Capital One", AMOUNT: "$1,200" },
      }),
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(mockChat).toHaveBeenCalledTimes(1);
    const sent = JSON.stringify(mockChat.mock.calls);
    for (const notSent of ["Lovelace", "Analytical Row", "Apt 3", "40741", "7319", "4821", "PO Box 301030", "Los Angeles"]) {
      expect(sent).not.toContain(notSent);
    }
    for (const given of ["Midland Credit Management", "Capital One", "$1,200", "Write the body of a debt validation demand letter."]) {
      expect(sent).toContain(given);
    }
    const letter = json.data.disputeLetter as string;
    expect(letter.startsWith("Ada Q. Lovelace\n12 Analytical Row\nApt 3\nLondon, KY 40741")).toBe(true);
    expect(letter).toContain("Midland Credit Management\nPO Box 301030\nLos Angeles, CA 90030");
    expect(letter).toContain("Re: Request for validation of debt, account ending in 4821");
    expect(json.data.model).toBe(mockChat.mock.calls[0][0]);
  });

  it("sends a letter to a bureau the bureau's name, never its address", async () => {
    const res = await POST(
      request({
        mode: "strategy",
        strategyId: "mov_challenge",
        bureau: "transunion",
        variables: {
          ORIGINAL_DISPUTE: "The Capital One late payment",
          BUREAU_RESPONSE: "Verified",
          RESPONSE_TIME: "45 days",
        },
      }),
    );

    expect(res.status).toBe(200);
    const sent = JSON.stringify(mockChat.mock.calls);
    expect(sent).toContain("TransUnion");
    expect(sent).not.toMatch(/P\.O\. Box 2000|Chester, PA|Lovelace/);
    expect((await res.json()).data.disputeLetter).toContain(
      "TransUnion LLC\nConsumer Dispute Center\nP.O. Box 2000\nChester, PA 19016",
    );
  });
});
