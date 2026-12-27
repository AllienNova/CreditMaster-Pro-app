/** @jest-environment node */

/**
 * createCheckoutSession: the link reaches Stripe on the session and on the
 * subscription the session creates (ADR-0016). Every webhook after Checkout
 * finds the user through it; before it existed, none could.
 */
const mockSessionsCreate = jest.fn();

// A plain constructor, not jest.fn: resetMocks (jest.config.js) strips a mock's
// implementation before every test, which would leave the client empty.
jest.mock("stripe", () =>
  function FakeStripe() {
    return { checkout: { sessions: { create: mockSessionsCreate } } };
  },
);
jest.mock("@/lib/payment/webhook-idempotency", () => ({
  isWebhookEventProcessed: jest.fn(),
  markWebhookEventProcessed: jest.fn(),
}));

process.env.STRIPE_SECRET_KEY = "sk_test_fake";

import { stripeService } from "../stripe-service";
import { parseSubscriptionLink, planLinkMetadata } from "../subscription-link";

const USER = "3f2c8a1e-9b7d-4c3a-8e21-5f6a7b8c9d0e";
const LINK = planLinkMetadata({ userId: USER, planId: "pro", interval: "month" });

async function openCheckout() {
  return stripeService.createCheckoutSession({
    priceId: "price_pro",
    customerId: "cus_1",
    link: LINK,
    successUrl: "https://app.fynvita.com/payment/success",
    cancelUrl: "https://app.fynvita.com/pricing",
  });
}

describe("stripeService.createCheckoutSession", () => {
  beforeEach(() => {
    mockSessionsCreate.mockReset();
    mockSessionsCreate.mockResolvedValue({
      id: "cs_1",
      url: "https://checkout.stripe.com/c/cs_1",
    });
  });

  it("puts the link on the session and on the subscription, and names the user", async () => {
    const session = await openCheckout();

    expect(session.id).toBe("cs_1");
    expect(mockSessionsCreate).toHaveBeenCalledWith({
      customer: "cus_1",
      mode: "subscription",
      payment_method_types: ["card"],
      line_items: [{ price: "price_pro", quantity: 1 }],
      client_reference_id: USER,
      metadata: LINK,
      subscription_data: { metadata: LINK },
      success_url: "https://app.fynvita.com/payment/success",
      cancel_url: "https://app.fynvita.com/pricing",
    });
  });

  it("sends what the webhook reads back as this user's plan", async () => {
    await openCheckout();

    // Stripe copies subscription_data.metadata onto the subscription and from
    // there onto each invoice; the webhook parses exactly that.
    const sent = mockSessionsCreate.mock.calls[0][0].subscription_data.metadata;
    expect(parseSubscriptionLink(sent)).toEqual({ kind: "plan", userId: USER });
  });
});
