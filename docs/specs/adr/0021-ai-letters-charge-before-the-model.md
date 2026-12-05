# ADR-0021 — Model-calling routes reserve credits before the model

- **Status:** Proposed (owner decision D1 in [review-20261205-remediation.md](../review-20261205-remediation.md), deadline 2026-12-19)
- **Date:** 2026-12-05
- **Deciders:** owner (product, money path); engineering proposes
- **Confidence:** high on the defect; medium on the reservation design (new table and RPC, not yet built)
- **Related:** [ADR-0002](0002-atomic-money-mutations-rpc.md) (atomic money mutations), [ADR-0017](0017-credit-ledger-spend-order-and-renewal.md) (spend order: allowance first, purchased last), **amends** [ADR-0019](0019-generated-letters-model-writes-the-body.md) decision 4

## Context

1. `/api/disputes/generate` checks the balance (`route.ts:228`), calls the model, then charges (`:257-264`, `:464-471`). `deductCredits` (`src/lib/credits/credit-service.ts:76-103`) returns `{success:false}` on a short balance; the route ignores it. A test asserts the route "still answers the letter when the credit deduction throws".
2. N parallel requests on a one-letter balance all reach the model; one charge succeeds. The compliance review (`:245-247`) is an uncharged second call.
3. Five more routes call a paid model with `withAuth` only, no charge and no limiter: `credit-repair/goodwill/route.ts:251-261`, `credit/analyze/route.ts:13`, `ai/consensus/route.ts:13`, `student-loans/strategy/route.ts:12`, `voice/synthesize/route.ts:75-76` (text-to-speech).
4. The ledger has no keyed refund. `add_credits` is idempotent only on a Stripe payment-intent id, for purchases (`20260501000000_credit_purchase_idempotency.sql:51-64`). `deduct_credits` splits a charge between allowance and purchased credits (ADR-0017) but does not record the split.

## Decision

Every API route that calls the model on a user's behalf reserves its credit cost through a keyed ledger reservation before the call, returns 402 when the reservation fails, and refunds that reservation once when no usable output comes back. Each such route has a per-user rate limit, and a test fails when a model-calling route is not registered as charged.

## Rationale

- `deduct_credits` is atomic (ADR-0002), so reserving first serializes concurrent requests on the balance; checking first cannot.
- Recording the split lets a refund return credits to the bucket they came from, so a refund cannot turn expiring allowance into permanent purchased credit.
- Refunding the allowance part only within the same period keeps a refund after renewal from stacking on the new allowance.
- The inventory test stops a sixth route from shipping uncharged.

## Amendment to ADR-0019

Decision 4 says a failing body "is a 500, and nothing is charged or saved". Under this ADR the credits are reserved and then refunded, so the user's balance ends where it began; the 400 and 422 refusals still happen before any credit is touched. The order becomes: validate → profile → identifying text → **reserve** → model → `findBodyProblem` (refund on failure) → compose → save.

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| Keep charge-after; treat `success:false` as 402 | Small change | Parallel requests still all reach the model | Leaves the cost leak open |
| Charge-after plus rate limit only | No refund logic | Bounds the leak, does not close it | Accepts a known leak |
| Profile row lock across generation | Exact | DB lock held across a multi-second network call | Lock across I/O |
| Refund through `add_credits` | Existing RPC | Not idempotent outside purchases; credits the purchased bucket | Wrong bucket; double refund on retry |

## Consequences

### Positive
- Credits match model calls; a short balance cannot produce output.

### Negative
- New table `credit_reservations`, a changed `deduct_credits` signature, and `refund_credits`, each needing pgTAP coverage and a down-migration.
- Goodwill letters, consensus, student-loan strategy and speech synthesis, free today, cost credits. Defaults: 50 for the first three *(hypothesis; same as `dispute_letter_single`)*, 15 for speech *(hypothesis; same as `chat_message`)*; `credit/analyze` uses the existing `credit_analysis` cost of 12.
- `deduct_credits` gains `p_key DEFAULT NULL`; its existing callers (`ai/chat`, `trading/signals`, `trading/backtest`, `trading/orders`) pass no key and behave as today.
- A user who steers the model into refusals gets those attempts refunded; the rate limit bounds this.

### Neutral / follow-ups
- Limiter: `rateLimit` (`src/lib/security/redis-rate-limiting.ts:220`), 10 per 15 minutes per user per route.
- Each refund is logged with route and user id; the refund rate below is computed from those logs.

## Revisit triggers

- Refunds exceed 5% of reservations on any route over a calendar month (from the refund log).
- `rateLimit` runs without Redis in a deployed environment: it then falls back to a per-process `Map` (`redis-rate-limiting.ts:30`) that does not hold across serverless instances.
- A provider's per-token price makes a fixed cost lose money on a route; then price by tokens.
