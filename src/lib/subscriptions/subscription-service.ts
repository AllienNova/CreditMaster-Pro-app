/**
 * Subscription Service
 *
 * The user's Fynvita plan as Stripe holds it. Plans are bought through Stripe
 * Checkout (ADR-0016); this service mirrors the result into `subscriptions` and
 * the profile's plan, and makes the changes a user asks for (cancel, change
 * plan) in Stripe. Every write of plan state goes through one database
 * function, apply_subscription_sync (20261022000250), so the webhook and the
 * user's own changes apply one entitlement rule, and a write from an older read
 * of Stripe never lands over a newer one.
 */

import { getServiceRoleClient } from "@/lib/supabase/service-role";
import type { Database } from "../supabase/types";
import { stripeService } from "../payment/stripe-service";
import { parseSubscriptionLink } from "../payment/subscription-link";
import { priceTiers, type SubscriptionTier } from "../payment/tier-mapping";
import { logger } from "../monitoring/logger";
import type Stripe from "stripe";

// Type helpers for Supabase operations
type SubscriptionRow = Database["public"]["Tables"]["subscriptions"]["Row"];
type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];

// Helper to get typed table references
const subscriptions = () => getServiceRoleClient().from("subscriptions");
const profiles = () => getServiceRoleClient().from("profiles");

const toIsoOrNull = (seconds: number | null | undefined): string | null =>
  seconds ? new Date(seconds * 1000).toISOString() : null;

/** Statuses a Stripe subscription never leaves. */
const FINAL_STATUSES: readonly Stripe.Subscription.Status[] = [
  "canceled",
  "incomplete_expired",
];

export type SubscriptionStatus =
  | "active"
  | "canceled"
  | "past_due"
  | "trialing";
export type { SubscriptionTier };

export interface Subscription {
  id: string;
  userId: string;
  stripeSubscriptionId: string;
  stripePriceId: string;
  status: string;
  currentPeriodStart?: Date;
  currentPeriodEnd?: Date;
  cancelAtPeriodEnd: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserProfile {
  id: string;
  fullName: string | null;
  subscriptionTier: SubscriptionTier;
  subscriptionStatus: Stripe.Subscription.Status | null;
  stripeCustomerId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Subscription Service Class with Stripe + Supabase
 */
class SubscriptionService {
  /**
   * Get user's active subscription
   */
  async getUserSubscription(userId: string): Promise<Subscription | null> {
    const { data, error } = await subscriptions()
      .select("*")
      .eq("user_id", userId)
      .in("status", ["active", "trialing"])
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        // Not found
        return null;
      }
      // Subscription error:('Failed to fetch subscription:', error);
      throw new Error(`Failed to fetch subscription: ${error.message}`);
    }

    return this.mapToSubscription(data);
  }

  /**
   * Get subscription by Stripe subscription ID
   */
  async getSubscriptionByStripeId(
    stripeSubscriptionId: string,
  ): Promise<Subscription | null> {
    const { data, error } = await subscriptions()
      .select("*")
      .eq("stripe_subscription_id", stripeSubscriptionId)
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        return null;
      }
      // Subscription error:('Failed to fetch subscription:', error);
      throw new Error(`Failed to fetch subscription: ${error.message}`);
    }

    return this.mapToSubscription(data);
  }

  /**
   * Cancel the user's plan in Stripe, at the end of the paid period unless
   * `immediately`. The row and the tier then follow Stripe: a plan canceled
   * at period end is still active and keeps its tier until Stripe ends it,
   * which customer.subscription.deleted then syncs.
   */
  async cancelSubscription(
    userId: string,
    immediately: boolean = false,
  ): Promise<Subscription> {
    const current = await this.getUserSubscription(userId);
    if (!current) {
      throw new Error("No active subscription found");
    }
    await stripeService.cancelSubscription(
      current.stripeSubscriptionId,
      immediately,
    );
    return this.reconcileOwn(current.stripeSubscriptionId);
  }

  /**
   * Move the user's plan to another price in Stripe. The tier follows the price
   * Stripe then bills, and only while the subscription is entitled: asking for
   * a plan grants nothing Stripe has not agreed to.
   */
  async changeSubscriptionPlan(
    userId: string,
    newPriceId: string,
  ): Promise<Subscription> {
    const current = await this.getUserSubscription(userId);
    if (!current) {
      throw new Error("No active subscription found");
    }
    await stripeService.updateSubscription(
      current.stripeSubscriptionId,
      newPriceId,
    );
    return this.reconcileOwn(current.stripeSubscriptionId);
  }

  /**
   * Get user profile
   */
  async getUserProfile(userId: string): Promise<UserProfile | null> {
    const { data, error } = await profiles()
      .select("*")
      .eq("id", userId)
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        return null;
      }
      // Subscription error:('Failed to fetch profile:', error);
      throw new Error(`Failed to fetch profile: ${error.message}`);
    }

    return this.mapToUserProfile(data);
  }

  /**
   * Return the user's Stripe customer id, creating and persisting one first
   * when the user has none. Every new free user starts without a customer, so
   * a first upgrade must not fail on its absence.
   */
  async ensureStripeCustomer(
    userId: string,
    email: string,
    fullName?: string | null,
  ): Promise<string> {
    const profile = await this.getUserProfile(userId);
    if (!profile) {
      // No profile row: a customer created now could never be saved, and
      // every retry would mint another orphan in Stripe.
      throw new Error("Profile not found; cannot create a Stripe customer");
    }
    if (profile.stripeCustomerId) return profile.stripeCustomerId;

    // Same key for the same user: two concurrent upgrade clicks (two tabs)
    // get the same Stripe customer back instead of two.
    const customer = await stripeService.createCustomer(
      email,
      fullName || profile.fullName || undefined,
      { userId },
      { idempotencyKey: `fynvita-customer-${userId}` },
    );

    // Write only if still unset; if another request won the race, use its id.
    const query = profiles();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (query as any)
      .update({ stripe_customer_id: customer.id })
      .eq("id", userId)
      .is("stripe_customer_id", null)
      .select("stripe_customer_id");
    if (error) {
      throw new Error(`Failed to save Stripe customer: ${error.message}`);
    }
    if (Array.isArray(data) && data.length > 0) return customer.id;

    const current = await this.getUserProfile(userId);
    if (current?.stripeCustomerId) return current.stripeCustomerId;
    throw new Error("Could not save the Stripe customer to the profile");
  }

  /**
   * customer.subscription.created, .updated and .deleted all end here.
   *
   * Stripe does not deliver events in order, so an event's copy of the
   * subscription can be older than one already applied: an `updated` (active)
   * handled before the `created` (incomplete) it follows would be overwritten,
   * leaving a paying user on Free. So the event is only a signal. The
   * subscription is read from Stripe as it stands now and written whole, and
   * any order or repetition of events gives the same result.
   *
   * The tier is the plan's while the subscriber is entitled and Free otherwise.
   * ADR-0016.
   */
  async syncSubscriptionFromStripe(stripeSubscriptionId: string): Promise<void> {
    await this.reconcile(stripeSubscriptionId);
  }

  /**
   * Brings the user's plan up to date with Stripe before a renewal is judged
   * against it: the invoice's subscription, and every other one of theirs
   * whose status can still change. Webhooks lag behind Stripe. A Pro plan that
   * has ended there, its cancellation not delivered yet, would keep the
   * profile on Pro, and a due Standard renewal would be refused for good.
   * Stripe says a canceled subscription "is a terminal state that can't be
   * updated", and an incomplete_expired one is replaced by a new subscription,
   * so those rows are not read again. Returns the invoice's subscription as
   * written, or null if no Fynvita user holds it.
   */
  async syncPlanSubscriptions(
    userId: string,
    stripeSubscriptionId: string,
  ): Promise<Subscription | null> {
    const { data, error } = await subscriptions()
      .select("stripe_subscription_id")
      .eq("user_id", userId)
      .notIn("status", FINAL_STATUSES);
    if (error) {
      throw new Error(`Failed to read the user's subscriptions: ${error.message}`);
    }
    const ids = new Set([
      stripeSubscriptionId,
      ...(data ?? []).map((row) => row.stripe_subscription_id),
    ]);
    let invoiceSubscription: Subscription | null = null;
    for (const id of ids) {
      const synced = await this.reconcile(id);
      if (id === stripeSubscriptionId) invoiceSubscription = synced;
    }
    return invoiceSubscription;
  }

  /**
   * Writes the subscription as Stripe has it now. Handlers overlap: one that
   * read the subscription before a cancellation can finish after another has
   * written it. So the token is taken BEFORE Stripe is read, and the database
   * drops a write whose token is older than the row's. Whatever order handlers
   * finish in, an earlier read never lands over a later one, and the change
   * that made a read stale has an event of its own whose sync reads it.
   * Returns null for a subscription no Fynvita user holds.
   */
  private async reconcile(
    stripeSubscriptionId: string,
  ): Promise<Subscription | null> {
    const syncToken = await this.nextSyncToken();
    const subscription = await stripeService.getSubscription(stripeSubscriptionId);
    const userId = await this.ownerOf(subscription);
    if (!userId) {
      logger.warn("Stripe subscription has no Fynvita user; ignored", {
        subscriptionId: subscription.id,
      });
      return null;
    }
    return this.applyFromStripe(subscription, userId, syncToken);
  }

  /** A token from the database's sequence; a later call gets a larger one. */
  private async nextSyncToken(): Promise<number> {
    const { data, error } = await getServiceRoleClient().rpc(
      "next_subscription_sync_token",
    );
    if (error) {
      throw new Error(`Failed to start subscription sync: ${error.message}`);
    }
    const token: unknown = data;
    if (typeof token !== "number" || !Number.isSafeInteger(token)) {
      throw new Error(`Subscription sync token is not an integer: ${String(token)}`);
    }
    return token;
  }

  /**
   * A user's own change. The subscription they hold has an owner unless its
   * row vanished in the meantime (an account erasure); that is an error, not
   * a quiet success.
   */
  private async reconcileOwn(stripeSubscriptionId: string): Promise<Subscription> {
    const synced = await this.reconcile(stripeSubscriptionId);
    if (!synced) {
      throw new Error(`Subscription ${stripeSubscriptionId} has no Fynvita user`);
    }
    return synced;
  }

  /**
   * The Fynvita user a subscription belongs to: the one its link names
   * (subscription-link.ts), or, for a subscription made before the link, the
   * one its row names. The database refuses a row that names someone else:
   * moving a paid plan between users is a decision, not a side effect of a
   * webhook.
   */
  private async ownerOf(
    subscription: Stripe.Subscription,
  ): Promise<string | null> {
    const linked = parseSubscriptionLink(subscription.metadata)?.userId;
    if (linked) return linked;
    return (await this.getSubscriptionByStripeId(subscription.id))?.userId ?? null;
  }

  /**
   * The one writer of plan state (20261022000250). In one transaction the
   * database writes the row as Stripe reports the subscription, unless a later
   * read already wrote it, and derives the profile's plan from all of the
   * user's subscriptions: the highest plan among those active, trialing or
   * past_due, Free otherwise. Returns the row as stored, which is the newer one
   * when this write was dropped.
   */
  private async applyFromStripe(
    subscription: Stripe.Subscription,
    userId: string,
    syncToken: number,
  ): Promise<Subscription> {
    // A plan subscription bills one price. With more items, which one is the
    // plan is a guess, and a renewal judged on it could grant the wrong tier.
    const [item, ...others] = subscription.items.data;
    if (!item || others.length > 0 || subscription.items.has_more) {
      throw new Error(
        `Subscription ${subscription.id} bills ${subscription.items.data.length}${subscription.items.has_more ? "+" : ""} items; a plan subscription bills exactly one`,
      );
    }
    const { data, error } = await getServiceRoleClient().rpc(
      "apply_subscription_sync",
      {
        p_sync_token: syncToken,
        p_user_id: userId,
        p_stripe_subscription_id: subscription.id,
        p_stripe_price_id: item.price.id,
        p_status: subscription.status,
        p_current_period_start: toIsoOrNull(item.current_period_start),
        p_current_period_end: toIsoOrNull(item.current_period_end),
        p_cancel_at_period_end: subscription.cancel_at_period_end,
        p_price_tiers: priceTiers(),
      },
    );
    if (error) {
      throw new Error(`Failed to save subscription: ${error.message}`);
    }
    return this.mapToSubscription(data as SubscriptionRow);
  }

  /**
   * Map database row to Subscription interface
   */
  private mapToSubscription(
    row: Database["public"]["Tables"]["subscriptions"]["Row"],
  ): Subscription {
    return {
      id: row.id,
      userId: row.user_id,
      stripeSubscriptionId: row.stripe_subscription_id,
      stripePriceId: row.stripe_price_id,
      status: row.status,
      currentPeriodStart: row.current_period_start
        ? new Date(row.current_period_start)
        : undefined,
      currentPeriodEnd: row.current_period_end
        ? new Date(row.current_period_end)
        : undefined,
      cancelAtPeriodEnd: row.cancel_at_period_end,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  /**
   * Map database row to UserProfile interface
   */
  private mapToUserProfile(
    row: Database["public"]["Tables"]["profiles"]["Row"],
  ): UserProfile {
    return {
      id: row.id,
      fullName: row.full_name,
      subscriptionTier: row.subscription_tier,
      subscriptionStatus: row.subscription_status,
      stripeCustomerId: row.stripe_customer_id,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }
}

// Export singleton instance
export const subscriptionService = new SubscriptionService();
export default subscriptionService;
