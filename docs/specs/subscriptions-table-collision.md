# `subscriptions` is two tables wearing one name

**Found:** 2026-09-17, while sourcing real data for `/api/financial/bills/optimizations`.
**Status:** open. Blocks consumer-subscription tracking entirely.
**Severity:** high — a shipped feature cannot write a row.

---

## What happened

Two migrations both declare `CREATE TABLE IF NOT EXISTS subscriptions`, for two
unrelated purposes:

1. **The Stripe billing table** — `stripe_subscription_id TEXT UNIQUE NOT NULL`,
   `stripe_price_id TEXT NOT NULL`, `status`, `current_period_start/end`,
   `cancel_at_period_end`. This is Fynvita's own billing relationship with the
   user.
2. **The consumer-subscription tracker** — `name`, `merchant_name`, `amount`,
   `frequency`, `category`, `next_billing_date`, `annual_cost`,
   `detected_from_bill_id`, `logo_url`, `cancellation_status`. This is the
   user's Netflix and gym membership.

`IF NOT EXISTS` made the second declaration a silent no-op, and a later
migration ALTERed the consumer columns onto the Stripe table. Verified against
the running database on 2026-09-17:

```
stripe_subscription_id  is_nullable = NO
stripe_price_id         is_nullable = NO
name                    is_nullable = YES
merchant_name           is_nullable = YES
amount                  is_nullable = YES
```

## Why it matters

A consumer subscription has no Stripe subscription and no Stripe price. Both
columns are `NOT NULL`, so **a row for the user's Netflix cannot be inserted**
without inventing a Stripe id — and inventing one would collide with the
`UNIQUE` constraint on the real billing table the moment two users' fake ids
matched, or silently corrupt billing lookups if one matched a real id.

The table currently holds 0 rows locally, so nothing has been lost yet. The
feature simply cannot have worked.

## What reads it today

Only admin/billing paths, all of them treating it as the Stripe table:
`src/app/api/admin/metrics`, `admin/subscriptions`, `admin/users/[id]`,
`admin/stats`. Those are correct as written and must keep working.

The consumer-subscription API routes (`/api/financial/subscriptions`,
`/subscriptions/stats`, `/subscriptions/insights`,
`/subscriptions/cancellation-info`) are all at 0% changed-line coverage and
have no working data path.

## The fix, and why it is not done here

Rename the consumer table. It needs its own migration creating
`tracked_subscriptions` (or folding into `recurring_bills`, which already
carries name, amount, frequency, due day, provider, average amount and a
detection confidence — and which the bills analysis now reads), then moving
the four consumer routes onto it and dropping the bolted-on columns from the
Stripe table.

That is a migration plus a route migration, and it is a decision about whether
consumer subscriptions are a distinct concept or a kind of recurring bill.
Doing it inside the bills de-fabrication commit would have been an unrelated
schema change smuggled into a rendering fix.

**Recommendation:** fold into `recurring_bills`. It already models everything
the consumer table declared, `detected_from_bill_id` implies the two were
always meant to be related, and one table means the bills screen and the
subscriptions screen cannot disagree about what a user pays every month.

## Guard

`scripts/audit-phantom-tables.js` and `audit-phantom-columns.js` already exist.
Neither catches this, because the table and every column genuinely exist — the
defect is that two concepts share them. A check that a `CREATE TABLE IF NOT
EXISTS` name is never declared twice across the migration set would have caught
it at the point the second declaration landed.
