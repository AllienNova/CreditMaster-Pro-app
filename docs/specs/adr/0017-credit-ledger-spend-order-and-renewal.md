# ADR-0017 — Credit ledger: purchased credits are spent last, and a renewal applies once per invoice

- **Status:** **Accepted 2026-10-22** (engineering decision inside the owner's Q8 choice, review-1792706547 run, slice S2a)
- **Date:** 2026-10-22
- **Related:** [ADR-0016](0016-stripe-subscription-linkage-and-billing-catalog.md) decision 4 (add-on credits roll over), migration `20261022000100_credit_ledger_spend_order_and_reset.sql`, test `supabase/tests/credit_ledger_test.sql`

## Context

Read from the code and measured on the local verification runtime on 2026-10-22.

1. `user_credits` holds three numbers: `credit_balance` (spendable), `subscription_allowance` and `purchased_credits`. `add_credits` raises `purchased_credits` when a pack is bought. Nothing ever lowered it: `deduct_credits` took from `credit_balance` only.
2. The renewal, `creditService.resetMonthlyAllowance`, called from `invoice.paid`, set `credit_balance = allowance + purchased_credits`, that is, the lifetime purchase total. Buy 1,000 credits, spend them, and every renewal after that gave all 1,000 back. The pgTAP test reproduces it on the old functions: after spending past the allowance, 500 purchased credits remain on a balance of 300.
3. The renewal was a read followed by a write in application code, with no key. Every Stripe redelivery of the same invoice ran it again and handed back whatever had been spent in between, and a spend landing between the read and the write was lost. The webhook's comment called the reset idempotent; it was not.
4. Q8 sends add-on grants into the same bucket as packs, so they would have regenerated too.

## Decision

1. **`purchased_credits` is the purchased credits remaining:** packs now, add-on grants from slice S2c. The table enforces `0 <= purchased_credits <= credit_balance`.
2. **The allowance is spent first, purchased credits after.** The allowance expires at renewal and purchased credits do not; spending purchased credits first would let the allowance lapse unspent and throw away value the user paid for. Each spend records how much came from purchased credits (`from_purchased`).
3. **A renewal is one database function, applied once per key.** `reset_monthly_allowance(user, allowance, period_key)` locks the user's row, sets the balance to the new allowance plus the purchased credits remaining, and records the reset with its key. A key already recorded returns `already_applied` and changes nothing, and a partial unique index on the key makes a second reset row impossible whatever writes it. `invoice.paid` passes the Stripe invoice ID.
4. **Existing rows are brought inside the invariant** by lowering `purchased_credits` to the balance where it exceeds it. No balance changes.

## Alternatives considered

| Alternative | Why not |
|---|---|
| Spend purchased credits first | The allowance would lapse unspent at renewal, so the user loses credits either way and the paid ones go first. |
| A ledger of individual grants with their own expiry | Purchased credits never expire (Q8), so one remaining-balance figure is enough. Per-grant lots add a table and spend-order rules for no behavioural difference. |
| Keep the reset in application code and check for an earlier reset first | A check and a write in separate round trips race: two deliveries can both pass the check. The lock, the check and the write have to be one transaction. |
| Key the reset by subscription period instead of invoice | The invoice is what Stripe redelivers, and the revenue ledger is already keyed on it. Plan changes use `proration_behavior: create_prorations`, so no paid invoice arrives mid-period today. |

## Consequences

- An allowance is granted once per paid subscription invoice. If plan changes were ever invoiced immediately, the reset would apply at that invoice: the allowance follows what the user is paying for, from the moment they pay.
- Free-tier and annual-plan users get no paid invoice each month, so nothing renews their allowance. That gap predates this decision: no scheduled renewal exists. Slice S10 needs a monthly schedule for annual plans; it can call the same function with a key per user and month, and the free tier can use the same job.
- `period_end` is still set to 30 days after the reset, which is right for monthly plans only. The schedule in S10 owns the period for annual plans.
