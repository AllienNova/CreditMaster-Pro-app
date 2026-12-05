# ADR-0022 — Plan upgrades apply once their invoice is paid

- **Status:** Proposed (owner decision D3 in [review-20261205-remediation.md](../review-20261205-remediation.md), deadline 2026-12-19)
- **Date:** 2026-12-05
- **Deciders:** owner (billing semantics); engineering proposes
- **Confidence:** high on the Stripe mechanism (SDK types and Stripe docs); medium on the allowance top-up (new RPC, not yet built)
- **Related:** [ADR-0016](0016-stripe-subscription-linkage-and-billing-catalog.md) Amendments (2026-10-22) item 2 (one writer of plan state; entitlement by status), **amends** [ADR-0017](0017-credit-ledger-spend-order-and-renewal.md)

## Context

1. `stripeService.updateSubscription` (`src/lib/payment/stripe-service.ts:300-317`) swaps the price with `proration_behavior: "create_prorations"` and no `payment_behavior`. Stripe applies the change at once; the proration is billed at renewal.
2. The plan change passes Stripe's reply to `apply_subscription_sync`, which grants the new tier at once. `past_due` stays entitled (`20261022000250:91`). An upgrade is therefore free until renewal, and through dunning if that charge fails.
3. With `payment_behavior: "pending_if_incomplete"` Stripe holds an item change in `subscription.pending_update` until the invoice the update creates is paid; `proration_behavior: "always_invoice"` creates and charges that invoice at once (`node_modules/stripe/types/SubscriptionsResource.d.ts:1071,1841`; Stripe docs, *Pending updates*). Stripe emits `customer.subscription.pending_update_applied` and `customer.subscription.pending_update_expired`. A pending update expires after at most 23 hours. Pending updates need `collection_method = charge_automatically`; plan Checkout is card-only (`stripe-service.ts:371,398`).
4. The sync reads `subscription.items.data[0].price` (`src/lib/subscriptions/subscription-service.ts:357,369`), which keeps the old price while an update is pending.
5. ADR-0017 keys allowance renewal on period invoices and says "an invoice of prorations alone … renews nothing", on the premise that `create_prorations` sends no mid-period invoice (`adr/0017…md:30,34`). Under this ADR an upgrade does send one, so without a change the user would hold the new tier with the old allowance until the next period.

## Decision

An upgrade (the new tier ranks higher, or the same tier moves from monthly to annual) is sent with `proration_behavior: "always_invoice"` and `payment_behavior: "pending_if_incomplete"`; the tier changes only when Stripe applies the update, and the paid proration invoice tops the allowance up to the new tier's. A downgrade applies at once with `create_prorations`. An upgrade is refused while the subscription is `past_due`.

## Amendment to ADR-0017

Add to its Consequences: a paid proration invoice for an upgrade grants, once per invoice id and under the profile lock, the new tier's allowance minus everything already granted this period, earlier top-ups included, never less than zero (`apply_upgrade_allowance`), so repeated upgrades within a period cannot grant more than the highest tier's allowance. It does not move `period_end`. Invoices of prorations for anything else still renew nothing.

## Rationale

- Granting on payment matches how Checkout grants a new plan.
- The sync rule is unchanged: it keeps reading the item price, so ADR-0016's single writer holds.
- `pending_if_incomplete` over `error_if_incomplete`: a card needing 3DS leaves a pending update the user can complete on Stripe's hosted invoice page (`latest_invoice.hosted_invoice_url`), instead of failing outright.
- Refusing upgrades while `past_due` avoids stacking a second unpaid invoice on an overdue one.

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| Keep `create_prorations` (today) | Instant upgrade | Free until renewal; kept through dunning | Gives the upgrade away |
| `always_invoice` + `error_if_incomplete` | Synchronous answer | A 3DS card fails the change; the user has nowhere to complete it | Worse for SCA |
| Upgrade through a new Checkout session | Reuses a tested path | Two subscriptions during the switch | More moving parts |
| No allowance top-up; wait for the next period | No new RPC | User pays for Pro and gets Standard credits for up to a month | Charges for credits not granted |

## Consequences

### Positive
- An upgrade is never free, and a paid upgrade gets its credits.

### Negative
- The plan route returns 202 `{status:"pending_payment", invoiceUrl}`; web and mobile send the user to the hosted invoice page and show a waiting state.
- A pending update that expires must be retried; the UI says so.
- New RPC `apply_upgrade_allowance`, with pgTAP replay coverage and a down-migration.

### Neutral / follow-ups
- Handle the two pending-update events through the sync. **Operator:** subscribe the webhook endpoint to them.
- Tier order gets a test tying the SQL array, the TS union and the profiles CHECK together, since "upgrade" depends on it.

## Revisit triggers

- A plan payment method outside Stripe's pending-updates list is offered, or Checkout stops being card-only.
- Subscriptions move to `billing_mode=flexible`.
- More than 10 support tickets about expired or stuck upgrades in a calendar month.
