/**
 * @jest-environment node
 *
 * Integration tests for POST /api/payment/billing/plan (TASK-WBH-03 / FND-017)
 *
 * New contract (real Stripe control flow — FND-017 is fixed):
 *   - No active subscription → { status: "redirect", checkoutUrl }
 *   - Existing subscription  → changeSubscriptionPlan → { status: "updated", subscription }
 *   - Cancel path            → cancelSubscription     → { status: "updated", subscription }
 *   - planId === "free"      → cancelSubscription     → { status: "updated", subscription }
 *   - Invalid planId         → 400
 *
 * Do NOT assert synchronous "active" status — that was FND-017.
 */

import { NextRequest } from "next/server";

// ── Module mocks (before imports) ───────────────────────────────────────────

jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role");
jest.mock("@/lib/auth/rbac");
jest.mock("@/lib/subscriptions/subscription-service", () => ({
  subscriptionService: {
    getUserSubscription: jest.fn(),
    cancelSubscription: jest.fn(),
    changeSubscriptionPlan: jest.fn(),
    getUserProfile: jest.fn(),
    ensureStripeCustomer: jest.fn(),
  },
}));
jest.mock("@/lib/payment/stripe-service", () => ({
  stripeService: {
    createCheckoutSession: jest.fn(),
  },
  SUBSCRIPTION_PLANS: [
    { id: "free",    name: "Free",    priceId: "price_free",    price: 0,      interval: "month", features: [] },
    { id: "pro",     name: "Pro",     priceId: "price_pro",     price: 99.99,  interval: "month", features: [] },
    { id: "standard",name: "Standard",priceId: "price_standard",price: 29.99,  interval: "month", features: [] },
  ],
}));

import { POST } from "../route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { resolveRoleFromDb } from "@/lib/auth/resolve-role";
import { rbac } from "@/lib/auth/rbac";
import { subscriptionService } from "@/lib/subscriptions/subscription-service";
import { stripeService } from "@/lib/payment/stripe-service";

// ── Fixtures ─────────────────────────────────────────────────────────────────

const mockUser = { id: "user-premium-1", email: "premium@example.com", role: "premium" };

const mockActiveSub = {
  id: "sub-db-001",
  userId: mockUser.id,
  stripeSubscriptionId: "sub_stripe_001",
  stripePriceId: "price_standard",
  status: "active",
  cancelAtPeriodEnd: false,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

const mockUpdatedSub = {
  ...mockActiveSub,
  stripePriceId: "price_pro",
};

const mockCanceledSub = {
  ...mockActiveSub,
  status: "canceled",
  cancelAtPeriodEnd: true,
};

const mockProfile = {
  id: mockUser.id,
  fullName: "Test User",
  subscriptionTier: "pro" as const,
  subscriptionStatus: "active" as const,
  stripeCustomerId: "cus_test_001",
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

const APP_URL = "https://app.fynvita.com";

/** The options object the route passed to createCheckoutSession. */
const sessionArgs = () =>
  (stripeService.createCheckoutSession as jest.Mock).mock.calls[0][0] as {
    priceId: string;
    customerId: string;
    link: Record<string, string>;
    successUrl: string;
    cancelUrl: string;
  };

// The request arrives at a forged host: nothing it says may reach Checkout.
function makeRequest(body: Record<string, unknown>): NextRequest {
  const url = "https://evil.example/api/payment/billing/plan";
  return {
    url,
    method: "POST",
    headers: new Headers({ authorization: "Bearer valid.jwt.token" }),
    nextUrl: new URL(url),
    json: jest.fn().mockResolvedValue(body),
  } as unknown as NextRequest;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("POST /api/payment/billing/plan", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NEXT_PUBLIC_APP_URL = APP_URL;
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: true,
      user: mockUser,
    });
    (resolveRoleFromDb as jest.Mock).mockResolvedValue("premium");
    (rbac.hasPermission as jest.Mock).mockReturnValue(true);
    (subscriptionService.getUserSubscription as jest.Mock).mockResolvedValue(null);
    (subscriptionService.getUserProfile as jest.Mock).mockResolvedValue(mockProfile);
    (subscriptionService.ensureStripeCustomer as jest.Mock).mockResolvedValue("cus_test_001");
    (subscriptionService.changeSubscriptionPlan as jest.Mock).mockResolvedValue(mockUpdatedSub);
    (subscriptionService.cancelSubscription as jest.Mock).mockResolvedValue(mockCanceledSub);
    (stripeService.createCheckoutSession as jest.Mock).mockResolvedValue({
      url: "https://checkout.stripe.com/session/test_001",
    });
  });

  // ── Negative auth ──────────────────────────────────────────────────────────

  it("returns 401 when JWT is missing or invalid", async () => {
    (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
      valid: false,
      user: null,
    });
    const res = await POST(makeRequest({ planId: "pro" }));
    expect(res.status).toBe(401);
    expect(subscriptionService.getUserSubscription).not.toHaveBeenCalled();
    expect(subscriptionService.changeSubscriptionPlan).not.toHaveBeenCalled();
  });

  it("returns 403 when user lacks billing:update permission", async () => {
    (rbac.hasPermission as jest.Mock).mockReturnValue(false);
    const res = await POST(makeRequest({ planId: "pro" }));
    expect(res.status).toBe(403);
    expect(subscriptionService.changeSubscriptionPlan).not.toHaveBeenCalled();
  });

  // ── Input validation ───────────────────────────────────────────────────────

  it("returns 400 when planId is not a known plan and cancelSubscription is not set", async () => {
    const res = await POST(makeRequest({ planId: "invalid-plan" }));
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.error).toMatch(/invalid plan/i);
  });

  // ── New subscription → redirect ────────────────────────────────────────────

  it("returns redirect with checkoutUrl when user has no active subscription", async () => {
    (subscriptionService.getUserSubscription as jest.Mock).mockResolvedValue(null);

    const res = await POST(makeRequest({ planId: "pro" }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe("redirect");
    expect(json.checkoutUrl).toBe("https://checkout.stripe.com/session/test_001");
    expect(sessionArgs()).toEqual({
      priceId: "price_pro",
      customerId: "cus_test_001",
      // Names the user to every webhook that follows (ADR-0016).
      link: { kind: "plan", userId: mockUser.id, planId: "pro", interval: "month" },
      successUrl: `${APP_URL}/payment/success?plan=pro`,
      cancelUrl: `${APP_URL}/payment/cancel?plan=pro`,
    });
    expect(subscriptionService.changeSubscriptionPlan).not.toHaveBeenCalled();
  });

  it("builds the return URLs from configuration, never from the request's host", async () => {
    await POST(makeRequest({ planId: "pro" }));

    expect(sessionArgs().successUrl).not.toContain("evil.example");
    expect(sessionArgs().cancelUrl).not.toContain("evil.example");
  });

  it("returns 500 and creates nothing in Stripe when NEXT_PUBLIC_APP_URL is unset", async () => {
    delete process.env.NEXT_PUBLIC_APP_URL;

    const res = await POST(makeRequest({ planId: "pro" }));

    expect(res.status).toBe(500);
    expect(subscriptionService.ensureStripeCustomer).not.toHaveBeenCalled();
    expect(stripeService.createCheckoutSession).not.toHaveBeenCalled();
  });

  it("creates a Stripe customer lazily when the user has none, then redirects", async () => {
    (subscriptionService.getUserSubscription as jest.Mock).mockResolvedValue(null);
    (subscriptionService.ensureStripeCustomer as jest.Mock).mockResolvedValue("cus_new_001");
    (stripeService.createCheckoutSession as jest.Mock).mockResolvedValue({
      url: "https://checkout.stripe.com/session/new",
    });

    const res = await POST(makeRequest({ planId: "pro" }));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.status).toBe("redirect");
    expect(subscriptionService.ensureStripeCustomer).toHaveBeenCalledWith(
      mockUser.id,
      mockUser.email,
    );
    expect(sessionArgs()).toEqual(
      expect.objectContaining({ priceId: "price_pro", customerId: "cus_new_001" }),
    );
  });

  it("returns 500 when creating the Stripe customer fails", async () => {
    (subscriptionService.getUserSubscription as jest.Mock).mockResolvedValue(null);
    (subscriptionService.ensureStripeCustomer as jest.Mock).mockRejectedValue(
      new Error("stripe down"),
    );

    const res = await POST(makeRequest({ planId: "pro" }));
    expect(res.status).toBe(500);
  });

  // ── Existing subscription → change plan ───────────────────────────────────

  it("returns updated subscription when changing plan on existing subscription", async () => {
    (subscriptionService.getUserSubscription as jest.Mock).mockResolvedValue(mockActiveSub);

    const res = await POST(makeRequest({ planId: "pro" }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe("updated");
    expect(json.subscription).toBeDefined();
    expect(subscriptionService.changeSubscriptionPlan).toHaveBeenCalledWith(
      mockUser.id,
      "price_pro",
    );
    expect(stripeService.createCheckoutSession).not.toHaveBeenCalled();
  });

  // ── Cancel subscription ────────────────────────────────────────────────────

  it("cancels subscription when cancelSubscription=true", async () => {
    (subscriptionService.getUserSubscription as jest.Mock).mockResolvedValue(mockActiveSub);

    const res = await POST(makeRequest({ cancelSubscription: true }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe("updated");
    expect(subscriptionService.cancelSubscription).toHaveBeenCalledWith(mockUser.id);
    expect(subscriptionService.changeSubscriptionPlan).not.toHaveBeenCalled();
  });

  it("cancels subscription when planId is 'free'", async () => {
    (subscriptionService.getUserSubscription as jest.Mock).mockResolvedValue(mockActiveSub);

    const res = await POST(makeRequest({ planId: "free" }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe("updated");
    expect(subscriptionService.cancelSubscription).toHaveBeenCalledWith(mockUser.id);
    expect(subscriptionService.changeSubscriptionPlan).not.toHaveBeenCalled();
  });

  // ── Upstream errors → 500 ─────────────────────────────────────────────────

  it("returns 500 when changeSubscriptionPlan throws", async () => {
    (subscriptionService.getUserSubscription as jest.Mock).mockResolvedValue(mockActiveSub);
    (subscriptionService.changeSubscriptionPlan as jest.Mock).mockRejectedValue(
      new Error("Stripe unavailable"),
    );

    const res = await POST(makeRequest({ planId: "pro" }));
    const json = await res.json();
    expect(res.status).toBe(500);
    expect(json.error).toMatch(/failed to update plan/i);
  });

  it("returns 500 when createCheckoutSession throws", async () => {
    (subscriptionService.getUserSubscription as jest.Mock).mockResolvedValue(null);
    (stripeService.createCheckoutSession as jest.Mock).mockRejectedValue(
      new Error("Stripe session error"),
    );

    const res = await POST(makeRequest({ planId: "pro" }));
    const json = await res.json();
    expect(res.status).toBe(500);
    expect(json.error).toMatch(/failed to update plan/i);
  });
});
