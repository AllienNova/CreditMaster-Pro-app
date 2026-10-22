# ADR-0016 — Stripe subscription linkage, add-on Checkout, and one billing catalog

- **Status:** **Accepted 2026-10-22** (owner, during the review-1792706547 grilling pass, Q1, Q3 and Q8).
- **Date:** 2026-10-22
- **Related:** [ADR-0011](0011-multi-provider-payments-surface.md) (payments surface, invoice ledger), [remediation spec](../review-1792706547-remediation.md)

## Context

Read from the code on 2026-10-22, not recalled.

1. **No Stripe subscription is ever linked to a user.** `subscriptionService.handleSubscriptionCreated` returns unless `subscription.metadata.userId` is set, and no production code sets it: `createCheckoutSession` (both plan routes) passes neither `subscription_data.metadata` nor `client_reference_id`, and `createSubscription` passes no metadata. `checkout.session.completed` only logs. A user who pays for a plan through Checkout stays on Free, and `invoice.paid` books the revenue against no user. The webhook tests pass because they build subscriptions with `metadata.userId` by hand.
2. **Add-ons cannot be bought.** `/api/addons/subscribe` calls `subscriptions.create` with `payment_behavior: "default_incomplete"` and `expand: ["latest_invoice.payment_intent"]`. On the pinned API version (`2025-09-30.clover`) the invoice has no top-level `payment_intent`, so the request most likely fails; had it succeeded, the subscription would sit `incomplete` with no client secret to confirm it, while the page said "subscribed". Nothing keeps `addon_subscriptions` in step with Stripe, and nothing stops a second subscription to the same bundle.
3. **Add-on credits only move with the plan.** `resetCreditsForTier` adds active add-on credits at each plan renewal, so a free user never receives them and a mid-month buyer waits for the next renewal.
4. **Two catalogs.** `src/lib/pricing.ts` (display, `NEXT_PUBLIC_STRIPE_*` price IDs, annual prices) and `SUBSCRIPTION_PLANS` in `stripe-service.ts` (server, `STRIPE_*`, monthly only) agree today by convention. The pricing page defaults to Annual and shows annual prices that checkout cannot sell: the visitor is charged monthly.

## Decision

1. **Typed subscription metadata is the link.** Every Checkout session that creates a subscription sets `client_reference_id` to the user ID and `subscription_data.metadata` to `{ kind, userId, … }`, where `kind` is `"plan"` (with `planId`, `interval`) or `"addon"` (with `bundleType`). One module owns the metadata type, the writers and the parser; the webhook reads only what that module writes.
2. **The webhook routes on `kind`.** `customer.subscription.created/updated/deleted` and `invoice.paid` dispatch to the plan path or the add-on path. A subscription without `kind` is treated as a plan if it carries `userId` (legacy shape) and is otherwise logged and ignored. Handlers are idempotent and tolerate any event order: the first event that knows the subscription writes it, later ones update it.
3. **Add-ons are bought through Checkout** (`mode: "subscription"`), like plans and credit packs. The add-on row is created by the webhook, so it exists only once Stripe has a subscription. The subscribe route refuses (409) when the user already has a live subscription to that bundle; the database enforces it with a unique `stripe_subscription_id` and a partial unique index on `(user_id, bundle_type)` over live statuses.
4. **Add-on credits roll over.** Each paid add-on invoice grants the bundle's credits once, keyed by the invoice ID, through the same idempotent grant credit packs use. They do not expire. Add-ons leave the plan-renewal reset, so nothing is granted twice.
5. **The add-on catalog says what it does.** "Credit Repair Pro" no longer claims unlimited letters. "Additional Family Member" is withdrawn until family seats exist; it sold a seat the product does not have.
6. **One plan catalog.** Display and server read one module: ids, names, prices and features, with Stripe price IDs resolved server-side from `STRIPE_*_PRICE_ID` and, for annual, `STRIPE_*_ANNUAL_PRICE_ID`. No client code holds a price ID. The pricing page is rendered from the server's view of the catalog and offers Annual only for tiers whose annual price is configured. The chosen interval travels pricing → signup → billing → plan route → Checkout, and the plan route validates the (plan, interval) pair.

## Alternatives considered

| Alternative | Why not |
|---|---|
| On-page Payment Element for add-ons | A new dependency (`@stripe/react-stripe-js`) or hand-mounted Stripe.js, client-side confirmation and more failure states, for a flow the other two purchases already do with Checkout. |
| Add-on credits expire at the end of each add-on period | Needs per-grant expiry in the credit ledger (migration plus spend-order rules). Owner chose roll-over. |
| Keep add-on credits on the plan's renewal | Free users never receive what they paid for. |
| Monthly-only pricing until annual prices exist | Owner chose annual end to end; the configured-only rule keeps the page honest until the prices exist. |

## Consequences

- Plans bought before this change have Stripe subscriptions with no metadata and no `subscriptions` row. None exist (pre-launch); if any did, they would need a one-off backfill keyed by Stripe customer.
- Annual billing stays off until the owner creates annual Prices in Stripe and sets `STRIPE_*_ANNUAL_PRICE_ID`. The catalog's display prices must match those Prices; the env example says so.
- `NEXT_PUBLIC_STRIPE_*` price-ID variables become unused and can be removed from deployment config.
