import { NextRequest, NextResponse } from "next/server";
import { withPermission, type AuthedUser } from "@/lib/auth/api-guard";
import { subscriptionService } from "@/lib/subscriptions/subscription-service";
import { stripeService, SUBSCRIPTION_PLANS } from "@/lib/payment/stripe-service";
import { planLinkMetadata } from "@/lib/payment/subscription-link";

export const POST = withPermission(
  "billing:update",
  async (request: NextRequest, user: AuthedUser) => {
  try {
    const { planId, cancelSubscription } = await request.json() as {
      planId?: string;
      cancelSubscription?: boolean;
    };

    // ── Cancel path ──────────────────────────────────────────────────────────
    if (cancelSubscription || planId === "free") {
      const subscription = await subscriptionService.cancelSubscription(user.id);
      return NextResponse.json({ status: "updated", subscription });
    }

    // ── Validate planId ──────────────────────────────────────────────────────
    const plan = SUBSCRIPTION_PLANS.find((p) => p.id === planId);
    if (!plan) {
      return NextResponse.json(
        { error: "Invalid plan id" },
        { status: 400 },
      );
    }

    // ── Check for existing subscription ──────────────────────────────────────
    const existing = await subscriptionService.getUserSubscription(user.id);

    if (existing) {
      // Change plan on existing Stripe subscription
      const subscription = await subscriptionService.changeSubscriptionPlan(
        user.id,
        plan.priceId,
      );
      return NextResponse.json({ status: "updated", subscription });
    }

    // ── New subscription — redirect to Stripe Checkout ────────────────────────
    // The return URLs come from configuration, not the request: its origin
    // follows a Host or X-Forwarded-Host header a proxied request can forge,
    // and Checkout would send the paying user there (FND-020, as in
    // /api/payment/checkout). Checked before anything is created in Stripe.
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!appUrl) {
      console.error("Plan checkout misconfiguration: NEXT_PUBLIC_APP_URL is not set");
      return NextResponse.json(
        { error: "Failed to update plan" },
        { status: 500 },
      );
    }

    // A free user has no Stripe customer yet; create it lazily rather than
    // failing their first upgrade.
    const customerId = await subscriptionService.ensureStripeCustomer(
      user.id,
      user.email,
    );

    // Return to pages that exist: /payment/success and /payment/cancel.
    // (These pointed at /dashboard/billing, which has no page — a paying user
    // landed on a 404.) The link names the user to every webhook that follows.
    const session = await stripeService.createCheckoutSession({
      priceId: plan.priceId,
      customerId,
      link: planLinkMetadata({
        userId: user.id,
        planId: plan.id,
        interval: plan.interval,
      }),
      successUrl: `${appUrl}/payment/success?plan=${encodeURIComponent(plan.id)}`,
      cancelUrl: `${appUrl}/payment/cancel?plan=${encodeURIComponent(plan.id)}`,
    });

    return NextResponse.json({ status: "redirect", checkoutUrl: session.url });
  } catch (error) {
    console.error("Update plan error:", error);
    return NextResponse.json(
      { error: "Failed to update plan" },
      { status: 500 },
    );
  }
},
);
