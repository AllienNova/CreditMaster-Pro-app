/**
 * Which Fynvita user a Stripe subscription belongs to, and what it is for
 * (ADR-0016, decisions 1 and 2).
 *
 * Stripe knows nothing about our users, so the link travels as metadata. Every
 * Checkout session that creates a subscription sets `client_reference_id` to
 * the user and `subscription_data.metadata` to what this module writes. Stripe
 * copies that metadata onto the subscription and snapshots it onto each invoice
 * the subscription produces (`invoice.parent.subscription_details.metadata`),
 * so `customer.subscription.*` and `invoice.paid` can each find the user on
 * their own, in whatever order they arrive.
 *
 * Nothing set it before: every webhook returned early for want of a user ID, so
 * a user who paid for a plan stayed on Free. The webhook reads only what this
 * module writes.
 */
import { z } from "zod";

export type PlanInterval = "month" | "year";

// planId and interval are written for whoever reads the subscription in
// Stripe; the webhook takes the tier from the price billed, never from here.
const planLink = z.object({ kind: z.literal("plan"), userId: z.uuid() });

/** Before the link existed, the only shape was a bare `userId`. */
const legacyLink = z.object({ userId: z.uuid() });

export interface PlanLink {
  kind: "plan";
  userId: string;
}

export type SubscriptionLink = PlanLink;

/** What this module writes to Stripe metadata, whose values must be strings. */
export type LinkMetadata = Record<string, string> & { userId: string };

/** Stripe metadata for a subscription to a plan. */
export function planLinkMetadata(link: {
  userId: string;
  planId: string;
  interval: PlanInterval;
}): LinkMetadata {
  return {
    kind: "plan",
    userId: link.userId,
    planId: link.planId,
    interval: link.interval,
  };
}

/**
 * The link a subscription or invoice carries, or null when it carries none this
 * module wrote. The webhook ignores a null link: there is no user to apply it to.
 */
export function parseSubscriptionLink(
  metadata: Record<string, string> | null | undefined,
): SubscriptionLink | null {
  if (!metadata) return null;

  const plan = planLink.safeParse(metadata);
  if (plan.success) return { kind: "plan", userId: plan.data.userId };

  if (!("kind" in metadata)) {
    const legacy = legacyLink.safeParse(metadata);
    if (legacy.success) return { kind: "plan", userId: legacy.data.userId };
  }
  return null;
}
