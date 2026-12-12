/**
 * What leaves the machine when a goodwill letter is written.
 *
 * Only the AIML adapter is stood in for. It is the HTTP client for the
 * external model and hands `messages` to that API unchanged
 * (src/lib/aiml-service.ts, `chat`). The service, the orchestrator and the
 * model router between here and the adapter are the real code, so this reads
 * exactly what would be sent.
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

import { resetAIOrchestrator } from "@/lib/ai-orchestrator";
import { negotiationService } from "../negotiation-service";

const request = {
  sender: {
    fullName: "Ada Q. Lovelace",
    address: "12 Analytical Row\nApt 3\nLondon, KY 40741",
  },
  creditorName: "Everyday Bank",
  latePaymentDate: "2024-06-15",
  letterDate: "2026-10-23",
  reason: "Medical emergency",
  accountLast4: "7319",
  circumstances: "I was in hospital for three weeks and missed one payment.",
  customerFor: "5+" as const,
  otherLatePayments: "none" as const,
};

beforeEach(() => {
  resetAIOrchestrator();
  mockChat.mockResolvedValue({
    choices: [
      {
        message: {
          content: "I am writing about the payment that was due on June 15, 2024.",
        },
      },
    ],
  });
});

it("sends the external model no name, no address and no account number", async () => {
  const letter = await negotiationService.generateGoodwillLetter(request);

  expect(mockChat).toHaveBeenCalledTimes(1);
  const sent = JSON.stringify(mockChat.mock.calls);
  for (const identifying of [
    "Lovelace",
    "Analytical Row",
    "Apt 3",
    "London, KY",
    "40741",
    "7319",
  ]) {
    expect(sent).not.toContain(identifying);
  }
  // The creditor, the date and the customer's own account are what the body
  // is written from.
  expect(sent).toContain("Everyday Bank");
  expect(sent).toContain("June 15, 2024");
  expect(sent).toContain("I was in hospital for three weeks");

  // The letter the user mails carries every one of them, set by our code.
  expect(letter).toContain(
    "Ada Q. Lovelace\n12 Analytical Row\nApt 3\nLondon, KY 40741",
  );
  expect(letter).toContain("account ending in 7319");
  expect(letter.endsWith("Sincerely,\n\nAda Q. Lovelace")).toBe(true);
});
