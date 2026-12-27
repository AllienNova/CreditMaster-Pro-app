# ADR-0017 — Credit ledger: purchased credits are spent last, and a renewal applies once per invoice

- **Status:** **Accepted 2026-10-22** (engineering decision inside the owner's Q8 choice, review-1792706547 run, slice S2a)
- **Date:** 2026-10-22
- **Related:** [ADR-0016](0016-stripe-subscription-linkage-and-billing-catalog.md) decision 4 (add-on credits roll over), migrations `20261022000100_credit_ledger_spend_order_and_reset.sql` and `20261022000252_plan_renewal_follows_the_plan.sql` (amendment 1), test `supabase/tests/credit_ledger_test.sql`

## Context

Read from the code and measured on the local verification runtime on 2026-10-22.

1. `user_credits` holds three numbers: `credit_balance` (spendable), `subscription_allowance` and `purchased_credits`. `add_credits` raises `purchased_credits` when a pack is bought. Nothing ever lowered it: `deduct_credits` took from `credit_balance` only.
2. The renewal, `creditService.resetMonthlyAllowance`, called from `invoice.paid`, set `credit_balance = allowance + purchased_credits`, that is, the lifetime purchase total. Buy 1,000 credits, spend them, and every renewal after that gave all 1,000 back. The pgTAP test reproduces it on the old functions: after spending past the allowance, 500 purchased credits remain on a balance of 300.
3. The renewal was a read followed by a write in application code, with no key. Every Stripe redelivery of the same invoice ran it again and handed back whatever had been spent in between, and a spend landing between the read and the write was lost. The webhook's comment called the reset idempotent; it was not.
4. Q8 sends add-on grants into the same bucket as packs, so they would have regenerated too.

## Decision

1. **`purchased_credits` is the purchased credits remaining:** packs now, add-on grants from slice S2c. The table enforces `0 <= purchased_credits <= credit_balance`.
2. **The allowance is spent first, purchased credits after.** The allowance expires at renewal and purchased credits do not; spending purchased credits first would let the allowance lapse unspent and throw away value the user paid for. Each spend records how much came from purchased credits (`from_purchased`).
3. **A renewal is one database function, applied once per key.** `reset_monthly_allowance(user, allowance, period_key)` locks the user's row, sets the balance to the new allowance plus the purchased credits remaining, and records the reset with its key. A key already recorded returns `already_applied` and changes nothing, and a partial unique index on the key makes a second reset row impossible whatever writes it. `invoice.paid` passes the Stripe invoice ID. *(Amendment 1 adds the plan and the billed period to the call.)*
4. **Existing rows are brought inside the invariant** by lowering `purchased_credits` to the balance where it exceeds it. No balance changes.

## Alternatives considered

| Alternative | Why not |
|---|---|
| Spend purchased credits first | The allowance would lapse unspent at renewal, so the user loses credits either way and the paid ones go first. |
| A ledger of individual grants with their own expiry | Purchased credits never expire (Q8), so one remaining-balance figure is enough. Per-grant lots add a table and spend-order rules for no behavioural difference. |
| Keep the reset in application code and check for an earlier reset first | A check and a write in separate round trips race: two deliveries can both pass the check. The lock, the check and the write have to be one transaction. |
| Key the reset by subscription period instead of invoice | The invoice is what Stripe redelivers, and the revenue ledger is already keyed on it. Plan changes use `proration_behavior: create_prorations`, so no paid invoice arrives mid-period today. |

## Consequences

- An allowance is granted once per paid subscription invoice that bills a period: the one with a subscription line that is not a proration, whose price sets the tier. An invoice of prorations alone (a plan change billed at once, which `create_prorations` does not do today) renews nothing, and the next period invoice renews at the new plan. *(Amended 2026-10-22, slice S2b: this line first said such an invoice would renew the allowance.)*
- Free-tier and annual-plan users get no paid invoice each month, so nothing renews their allowance. That gap predates this decision: no scheduled renewal exists. Slice S10 needs a monthly schedule for annual plans; it can call the same function with a key per user and month, and the free tier can use the same job.
- `period_end` is still set to 30 days after the reset, which is right for monthly plans only. The schedule in S10 owns the period for annual plans.

## Amendment 1 (2026-10-23, slice S2b): a renewal follows the plan

**Context.** Slice S2b made `invoice.paid` renew from the price the invoice billed, so an invoice that arrived before the subscription's own events still renewed the right plan. The key stayed the invoice ID alone. Codex review (round 4) showed what that allows: Stripe delivers events in no particular order and retries a failed one for days, so an invoice from before a plan change can land after the invoice from after it. Upgraded to Pro and renewed at 15,000, the user then gets the earlier Standard invoice's 5,000 while the profile says Pro. A downgrade overgrants the same way, and a user with two subscriptions gets the allowance of whichever invoice came last.

**Decision.**

1. `reset_monthly_allowance(user, tier, allowance, period_key, period_start)` replaces the three-argument function, which is dropped. It takes the profile's lock first, the same first lock as the subscription sync and erasure. It renews only when the key has not renewed before, `tier` is the profile's `subscription_tier`, and `period_start` (the start of the billed period) is later than `user_credits.renewed_period_start`. Otherwise nothing changes, and the outcome (`already_applied`, `not_current_plan`, `stale_period`) says why. A refused renewal creates no credits row.
2. `invoice.paid` reads from Stripe, before renewing, every subscription of the user whose status can still change, the invoice's included (`syncPlanSubscriptions`). Webhooks lag behind Stripe: an invoice can arrive before its subscription's `customer.subscription.created`, or before another plan's cancellation, and a plan derived from a stale row would refuse a renewal that is due (Codex round 5). Canceled and `incomplete_expired` rows are skipped; Stripe documents both as final.
3. A refused renewal is acknowledged: the payment is recorded, the email is sent and the outcome is logged. A refusal is the result, not a failure to retry, with the one exception in decision 5.
4. Rows renewed before `20261022000252` carry no billed period, so the migration sets `renewed_period_start` to the time their last renewal was applied. That invoice billed a period already under way, so the same period or an earlier one is refused and the next one passes. Rows never renewed keep NULL.
5. `not_current_plan` is not acknowledged while the invoice's own subscription, as the sync just read it, is still `incomplete`, `unpaid` or `paused`. A paid invoice moves those to entitled (the first invoice of a new subscription, the latest of a lapsed one), so Stripe has not yet applied the payment to the subscription, and acknowledging would lose the period's allowance for good. `invoice.paid` throws instead, and Stripe redelivers until the subscription reads as entitled (for up to three days in live mode; [Stripe webhooks, Automatic retries](https://docs.stripe.com/webhooks#automatic-retries)). Found by the qwen review of round 6.

**Alternatives considered.**

| Alternative | Why not |
|---|---|
| Renew at the profile's tier and ignore the invoice's | Every paid invoice would refill the balance at the current plan: the second subscription's invoices, and a late one from before an upgrade, each a mid-period refill. The invoice's tier is what tells the plan's own invoice from the others. |
| Store the governing subscription on the profile and accept only its invoices | Exact even for two subscriptions on the same plan, but it needs a new profile column kept in step by the sync. The tier check gives the same allowance in every case: two subscriptions on the same plan renew the same amount. |
| Fence by billed period only | An upgrade billed with a new period passes the period check whichever invoice comes first, and a second subscription's invoices interleave with the first's. |

**Consequences.**

- Every paid period invoice costs a Stripe read per subscription of the user that can still change, usually one.
- For a row renewed before the migration, an invoice whose period began between that renewal's period start and the moment it was applied is refused rather than granted twice.
- Two subscriptions on the same plan each renew it when billed. The allowance is the same either way; only the time of the refill differs.
- Slice S10's annual-plan schedule calls the same function with the profile's tier and the start of each month as the period.
- Codex round 4 also found the sync's profile lock could deadlock with erasure, which deleted subscriptions before locking the profile. `20261022000251` makes erasure take the profile lock first. Reproduced with two sessions before the change (erasure aborted, the user's rows left behind) and after it (erasure waits, then completes); `supabase/tests/erasure_lock_order_test.sql` checks the order.
