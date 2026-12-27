import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { subscriptionService } from "@/lib/subscriptions/subscription-service";
import { stripeService, SUBSCRIPTION_PLANS } from "@/lib/payment/stripe-service";
import { planLinkMetadata } from "@/lib/payment/subscription-link";

export const POST = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    // Parse request body — only trust priceId; URLs and trialDays are server-controlled
    const body = await request.json() as Record<string, unknown>;
    const { priceId } = body;

    // Fix 2: assert priceId is a string before any string-specific operations.
    // body is Record<string, unknown> so priceId is unknown — a client could
    // send a number, object, or array; reject those explicitly.
    if (typeof priceId !== "string" || !priceId) {
      return NextResponse.json(
        { error: "Invalid priceId: not a recognised subscription plan" },
        { status: 400 },
      );
    }

    // FND-019: Validate priceId against the server-side plan registry.
    // Reject unknown price IDs — do not forward arbitrary strings to Stripe.
    // Free has no Stripe price to sell.
    const plan = SUBSCRIPTION_PLANS.find((p) => p.priceId === priceId);
    if (!plan || plan.id === "free") {
      return NextResponse.json(
        { error: "Invalid priceId: not a recognised subscription plan" },
        { status: 400 },
      );
    }

    // FND-020: Build success/cancel URLs on the server.
    // Client-supplied successUrl/cancelUrl are intentionally NOT read from the
    // request body. String-concatenating client values opens an open-redirect
    // via payloads like "//evil.com" or "@evil.com". The server owns these paths.
    //
    // Fix 1: NEXT_PUBLIC_APP_URL is authoritative — no fallback to
    // request.nextUrl.origin, which can be influenced by a spoofed Host or
    // X-Forwarded-Host header on reverse-proxied deployments.
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!appUrl) {
      console.error("Checkout misconfiguration: NEXT_PUBLIC_APP_URL is not set");
      return NextResponse.json(
        { error: "Failed to create checkout session" },
        { status: 500 },
      );
    }
    const successUrl = `${appUrl}/payment/success`;
    const cancelUrl = `${appUrl}/pricing`;

    // Idempotent per user, so two clicks cannot mint two Stripe customers, and
    // a failure to save the customer to the profile is an error, not a shrug.
    const stripeCustomerId = await subscriptionService.ensureStripeCustomer(
      user.id,
      user.email,
    );

    // FND-021: no trial period. The client cannot manufacture one, and the
    // session no longer takes one at all. The link names the user to every
    // webhook that follows.
    const session = await stripeService.createCheckoutSession({
      priceId,
      customerId: stripeCustomerId,
      link: planLinkMetadata({
        userId: user.id,
        planId: plan.id,
        interval: plan.interval,
      }),
      successUrl,
      cancelUrl,
    });

    return NextResponse.json({ sessionId: session.id, url: session.url });
  } catch (error) {
    // Log the real error server-side; return a generic message to the client
    // so internal stack traces, host names, or connection details are not leaked.
    console.error("Checkout error:", error);
    return NextResponse.json(
      { error: "Failed to create checkout session" },
      { status: 500 },
    );
  }
});
