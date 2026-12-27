# ADR-0018 — Plan subscriptions and tracked merchant subscriptions are separate tables; billing rows are written by the server

- **Status:** **Accepted 2026-10-22** (engineering decision, review-1792706547 run, slice S2t; the direction was recorded in `20260110000002` as the correct fix and left as an M0 follow-up)
- **Date:** 2026-10-22
- **Related:** [ADR-0001](0001-migration-hygiene-reconcile-via-alter.md) (reconcile by forward migration; never edit an applied one), [ADR-0016](0016-stripe-subscription-linkage-and-billing-catalog.md) (plan subscriptions mirrored from Stripe), migration `20261022000300_tracked_subscriptions_own_table.sql`, test `supabase/tests/tracked_subscriptions_test.sql`

## Context

Read from the code and measured on the local verification runtime on 2026-10-22.

1. `subscriptions` is the Stripe plan table: `001_initial_schema` created it with the Stripe subscription and price IDs NOT NULL and the subscription ID unique. `20260110000002` meant to create a table of the third-party subscriptions a user tracks (a streaming service, a gym) under the same name. Its `CREATE TABLE IF NOT EXISTS` did nothing, and the reconciliation in that file added the tracker's eleven columns, its trigger and its policies to the Stripe table. The file's own comment called this a modelling conflict and named the fix: a table of its own.
2. Among those policies: any signed-in user could INSERT, UPDATE and DELETE their own `subscriptions` rows through the Data API. Measured: as `authenticated`, a forged row was inserted, a row's status changed, and a row deleted; repointing a row's subscription ID was stopped only by the unique constraint. `changeSubscriptionPlan` and `cancelSubscription` read that row and send its subscription ID to Stripe with the platform's key.
3. The tracker could store nothing: its INSERT omits the two NOT NULL Stripe columns and has failed every time.
4. It listed every `subscriptions` row of the user. Once ADR-0016 wrote plan rows, the user's Fynvita plan would have appeared on `/subscriptions` as a merchant subscription, with a cancellation flow that writes `pending_cancellation` onto it.
5. `admin/metrics` summed `subscriptions.amount`, a tracker column null on every Stripe row: MRR read zero.

## Decision

1. **Two concepts, two tables.** Tracked merchant subscriptions live in `tracked_subscriptions`, shaped as `20260110000002` defined them, with the tracker's annual-cost trigger. `cancellation_requests.subscription_id` references it. The tracker's columns and trigger leave `subscriptions`.
2. **Billing rows are written by the server.** `subscriptions` keeps its read-own policy (billing pages read it) and loses INSERT, UPDATE, DELETE and TRUNCATE for `anon` and `authenticated`. Only the Stripe sync writes it (ADR-0016).
3. **The tracker is reached through its API.** `tracked_subscriptions` grants nothing to client roles; the service uses the service role. `cancellation_requests` keeps read-own and loses client writes.
4. **Erasure reaches the new table.** `delete_user_data_cascade` is regenerated from the installed definition with one entry added.
5. **MRR is priced from the plan catalogue**, a twelfth for an annual plan, and a price the catalogue does not know fails the request rather than understating it.

## Alternatives considered

| Alternative | Why not |
|---|---|
| Filter Stripe rows out of the tracker's queries | Leaves the client write policies on the billing table, the failing tracker INSERT, and two vocabularies in one table. |
| Relax the Stripe columns to NULL and add a `kind` column | Weakens the billing table's integrity to accommodate a concept that does not belong in it. |
| Keep the Stripe table client-writable and validate rows server-side | The server reads the row to choose which Stripe subscription to change; a row the client wrote cannot be the authority for that. |

## Consequences

- This is a modelling correction, not the drift reconcile ADR-0001 governs, so it is not additive: it drops the tracker's columns, policies and trigger from the billing table. It is written to fail loudly on any state it does not expect (no `IF EXISTS`, plain `CREATE TABLE`), and it refuses to run, rather than drop data, if `cancellation_requests` has rows or any `subscriptions` row holds tracker data. Neither can exist where the tracker's insert always failed; a database where one does needs a person to move it.
- Hosted databases need this migration applied like the others (`docs/deployment/LAUNCH_CHECKLIST.md`, Gate C).
- `gdpr-erasure-cascade.test.ts` had matched only unqualified function definitions, so from `20260731000010` on it checked a July file; it now matches schema-qualified ones and lists `bank_connections` (renamed from `plaid_items` in `20260801000020`) and `tracked_subscriptions`.
