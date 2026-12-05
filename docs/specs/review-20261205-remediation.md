# Remediation plan — team review of the uncommitted tree, 2026-12-05

- **Status:** Proposed, revision 2 (after `team-plan-critic` round 1, [critic-review-20261205.md](critic-review-20261205.md)). Three owner decisions are open (D1–D3, §3). Every other item is decided by an accepted ADR or is an engineering call recorded here.
- **Branch / base:** `feat/uiux-review`, working tree against `93579cb` (225 changed files, +17,616 / −12,422; 74 untracked; `evidence/review-20261205/stat.txt`, `untracked.txt`).
- **Parent spec:** [review-1792706547-remediation.md](review-1792706547-remediation.md) (approved 2026-10-22). This plan extends it: each finding is mapped to the parent slice that owns it, and slices R0–R6 cover what the parent does not.
- **Evidence:** [`evidence/review-20261205/`](evidence/review-20261205/): the three reviewer reports (`security.md`, `arch.md`, `quality.md`), the reviewed file list, fresh logs.
- **Profile:** CRITICAL (payments, entitlement, authentication, RLS).

## 1. Evidence at planning time

Run on the tree at `93579cb` plus working changes, 2026-12-05:

| Command | Result | Log |
|---|---|---|
| `npx tsc --noEmit -p .` | exit 1, **24 errors**, all in 5 test files | `evidence/review-20261205/tsc-20261205.log` |
| `npx jest` on those 5 files | exit 1, 5 suites failed, **19 failed / 171 passed** | `evidence/review-20261205/jest-five-files-20261205.log` |
| Scoped web jest: payment, credits, subscriptions, disputes, credit-repair, paper (quality reviewer) | 1,074 pass, 17 fail (same cause) | `quality.md` |
| `mobile-app`: `npx tsc --noEmit`, scoped jest (quality reviewer) | 0 errors; 135 suites, 1,760 tests pass | `quality.md` |
| `git diff 0606d4c -- supabase/migrations/20260921000000_credit_freeze_and_identity_theft.sql \| wc -l` | `0` | this session |

**Not run:** `npm run lint`, full `npm test`, `npm run build`, `test:coverage:changed`, pgTAP, `npm audit`. The Done gate (§6) runs all of them.

**Dispute resolved.** Security L4 read the change to `20260921000000` as a new edit to an applied migration. The diff against `0606d4c`, the commit that created the file, is empty: the working tree restores it exactly, undoing the in-place edits of `95636b4` and `4d6580a` (parent slice 8). L4 is withdrawn.

## 2. Findings, mapped

| ID | Sev | Finding (evidence) | Decided by | Owner |
|---|---|---|---|---|
| F-01 | CRITICAL | Parent slice 9d deleted `AIOrchestrator.generateDispute`, `DisputeService.generateDisputeLetter`, `disputesDbService.createDispute`, `POST /api/credit-repair/disputes`; 5 test files still call them. tsc 24, jest 19 failed. | Parent 9d | **R0** |
| F-02 | MED | Replacement tests are untracked: `src/lib/prompts/__tests__` and the other test paths in `untracked.txt`. | — | **R0** |
| F-03 | HIGH | `/pricing` defaults to Annual (`src/app/pricing/page.tsx:16-17`), shows "billed annually (save $Y)" (`:206-211`); CTA drops the cycle (`:289-294`); server plans monthly only (`stripe-service.ts:139-219`). | ADR-0016 decision 6; parent Q3 | **R1** (parent 10) |
| F-04 | HIGH | Two catalogues; `SUBSCRIPTION_PLANS.features` (`stripe-service.ts:140-230`) still carries removed claims, rendered at `billing/subscription/page.tsx:238` via `GET /api/payment/billing`. | ADR-0016 decision 6 | **R1** |
| F-05 | MED | Import cycles `tier-mapping ↔ stripe-service`, `subscription-service ↔ stripe-service`, hidden by `await import`. | Follows F-04 | **R1** |
| F-06 | MED | Allowance literals in `pricing.ts` `limits` and comparison rows, `src/app/page.tsx:929`; the ledger grants from `TIER_CREDITS` (`src/lib/credits/credit-costs.ts`, per `arch.md` M3). | — (code fact) | **R1** |
| F-07 | MED | MRR price maps in `admin/stats/route.ts:24-31`, `admin/analytics/route.ts:132-139`. | ADR-0018 decision 5 | **R1** |
| F-08 | MED | `getUserSubscription` (`subscription-service.ts:79`) treats only `active, trialing` as current and takes the newest row; SQL (`20261022000250:91,155-164`) entitles `past_due` and picks the governing row. | ADR-0016 Amendments (2026-10-22) item 2 | **R2** |
| F-09 | MED | Plan change (`stripe-service.ts:300-317`): `create_prorations`, no `payment_behavior`; new tier granted before payment. | — | **R3**, ADR-0022, **D3** |
| F-10 | MED | `/api/disputes/generate` checks before the model, charges after, ignores `success:false`, no limiter (`route.ts:228,257-264,464-471`). | — | **R4**, ADR-0021, **D1** |
| F-11 | MED | `/api/credit-repair/goodwill` calls the model with no charge or limiter (`route.ts:251-261`). | — | **R4** |
| F-12 | HIGH | Passkey verify checks no signature, returns a sign-in link (`webauthn/authenticate/verify/route.ts:108-187`); public (`PUBLIC_ROUTES.ts:18-19`). Latent behind RLS. | `20261022000310:23-24` defers to owner | **R5**, ADR-0023, **D2** |
| F-13 | MED | `webauthn_challenges` policy `FOR ALL USING (true)` (`20260204000001:78-82`). | Same | **R5** |
| F-14 | MED | `proactive-alert-engine.ts:526-544` reads tracker columns `20261022000300` dropped. | ADR-0018 decisions 1, 3 | **R6** |
| F-15 | LOW | `record_freeze_status` `SET search_path TO 'public'` (`20261023000000:72`). | `20261022000251:13-16` | **R6** |
| F-16 | MED | Four more routes call a paid model with `withAuth` only, no charge or limiter: `credit/analyze/route.ts:13`, `ai/consensus/route.ts:13`, `student-loans/strategy/route.ts:12`, `voice/synthesize/route.ts:75-76` (text-to-speech) (critic F-002 and round 2, verified). | — | **R4** |
| F-17 | LOW | Tier order lives in SQL (`20261022000250:88-89`), the TS union (`tier-mapping.ts:16-31`) and the profiles CHECK, with no test tying them (arch L3). | — | **R3** |
| F-18 | LOW | Pages link to deleted `/credit-repair/disputes` (`credit-repair/page.tsx:149`, `credit-repair/cards/page.tsx:108,340`) (arch L1). | — | Parent 11 |
| F-19 | LOW | `credit-reset.ts:19` falls back to free-tier credits silently (arch L2). | FND-018 rule | Parent 11 |
| F-20 | LOW | Stale 4-value status unions: `auth-service.ts:44`, `stripe-service.ts:116`, `subscription-service.ts:38-42` (arch L4). | — | **R2** |
| F-21 | LOW | `Bureau` imported from a server module by `CreateDisputeForm.tsx:6`, `ReportItemPicker.tsx:14` (arch L6). | — | Parent 11 |
| F-22 | LOW | Duplicated helpers in `generate/route.ts` and `goodwill/route.ts` (arch L7). | — | **R4** (both routes are rewritten there) |
| F-23 | LOW | Three body generators repeat the chat-then-check tail (`ai-orchestrator.ts:262-279,331-345,377-391`) (arch L8). | — | Parent 11 |
| F-24 | LOW | Stale header `disputes/dispute-service.ts:10`; hand-mirrored mobile DTOs (arch L9). | — | Parent 11 |
| F-25 | LOW | User text in prompts has no delimiters (`ai-orchestrator.ts:249-256,314-327,365-368`) (security L2). | — | Parent 11 |
| F-26 | LOW | Audit IP trusts the left-most `X-Forwarded-For` hop (`audit/client-inet.ts:22`) (security L3). | — | Parent 11 |
| F-27 | LOW | `useReportItems` reports loading forever without `userId`; double-submit window in `CreateDisputeForm` (quality L1, L2). | — | Parent 11 |
| F-28 | LOW | `disputable-items` matches "charge" inside "discharged" (quality L3). | — | Parent 11 |
| F-29 | LOW | Mobile `withDeadline` keeps running after it gives up (quality L4). | — | Parent 11 |
| F-30 | LOW | `register/verify` must be checked for attestation verification and session-bound `user_id` (security H1 fix note). | — | Recorded for the passkey feature spec (ADR-0023); moot while R5 keeps the route off |

## 3. Owner decisions

Deadline for all three: **2026-12-19**.

| # | Question | Recommended default | If declined | If the deadline passes |
|---|---|---|---|---|
| **D1** | AI routes reserve credits **before** the model, refuse with 402 when the reservation fails, refund once on failure; five routes get a credit cost and a limiter (ADR-0021). Reverses a tested fail-open choice. | Yes. New costs: `goodwill_letter` 50, `ai_consensus` 50, `student_loan_strategy` 50 *(hypothesis; same as `dispute_letter_single`)*, `voice_synthesis` 15 *(hypothesis; same as `chat_message`)*; `credit/analyze` uses the existing `credit_analysis` 12. | Keep charge-after but treat `success:false` as 402 and add the limiters; ADR-0021 records the accepted leak. | R4 stays parked; F-10, F-11, F-16 stay open and are added to `docs/deployment/LAUNCH_CHECKLIST.md` as a launch condition. |
| **D2** | Passkey login off until it verifies signatures (ADR-0023)? | Yes: all five WebAuthn routes 404 behind a flag, both passkey components hidden, tables closed to clients. | Build verification in R5 with `@simplewebauthn/server` (new dependency) before any client change. | Default applies: R5 runs as "off". It closes a live anon-key leak (F-13). |
| **D3** | Upgrades apply only once paid (ADR-0022)? | Yes, with the ADR-0017 amendment that a paid upgrade tops up the allowance. | Keep immediate upgrades; record that an upgrade is free until renewal. | R3 stays parked; F-09 added to the launch checklist. |

R0, R1, R2 and R6 need no decision and can start now.

## 4. Slices

Each slice is tests first, one or more focused commits, verified by the parent spec's commit pipeline. Rollback: every slice is a set of commits revertible with `git revert`; migrations get a forward down-migration (noted per slice), never an edit (ADR-0001).

### R0 — Green the tree (first)
- Delete the dead `describe`s and imports for the four deleted APIs in the five F-01 files. Before deleting a case, find the behaviour it guarded in `generateDisputeLetterBody` and its tests in `ai-orchestrator.test.ts`; port any case with no equivalent.
- `api/credit-repair/__tests__/integration.test.ts`, `performance.test.ts`: delete cases for the removed `POST`; keep `GET`.
- Stage every test path in `untracked.txt` with the slice that owns it.
- **Acceptance:** `npx tsc --noEmit -p .` exit 0; `npx jest` on the 5 files exit 0; `git status --porcelain -- $(grep __tests__ docs/specs/evidence/review-20261205/untracked.txt)` prints no `??` line; per-file case-count delta in the commit message.

### R1 — One plan catalogue, annual end to end (parent slice 10)
Implements ADR-0016 decision 6:
1. `src/lib/payment/plan-catalog.ts`: ids, names, monthly and annual display prices in cents, interval, features; no Stripe SDK import. The server resolver reads `STRIPE_*_PRICE_ID` / `STRIPE_*_ANNUAL_PRICE_ID` and **throws** on an unset monthly var; the `|| "price_family_plus"` style fallbacks (`stripe-service.ts:217` and siblings) are removed (FND-018). An unset annual var means "annual not offered".
2. `tier-mapping`, `plan-lookup`, `stripe-service`, `subscription-service` import the catalogue statically; the `await import` workarounds go.
3. `pricing.ts` keeps display copy keyed by plan id; `creditsPerMonth`, `limits` and comparison rows derive from `TIER_CREDITS` and `CREDIT_COSTS`; `src/app/page.tsx:929` uses the same helper.
4. `/api/payment/billing` serves catalogue features; the claims gate covers that response.
5. `/pricing` offers Annual only for tiers whose annual price is configured and defaults to Monthly; the cycle travels pricing → signup → billing → plan route → Checkout; the plan route validates the (plan, interval) pair.
6. `admin/stats`, `admin/analytics` use `monthlyCents(priceId)` (moved from `admin/metrics/route.ts:13-23` into lib).
7. **Monthly allowance schedule** for annual plans and the free tier (ADR-0017 Consequences, `adr/0017…md:35-36`): a scheduled job calls `reset_monthly_allowance` with a key per user and month. Annual is not offered until this job exists and is tested; the annual env vars stay unset until then (operator note in `.env.example`).
- **Acceptance:** test that every price `/pricing` can render resolves to a catalogue entry; test that `/pricing` shows no Annual control with annual vars unset; test that the resolver throws on an unset monthly var; claims gate passes on `/api/payment/billing`; `npx madge --circular --extensions ts src/lib/payment src/lib/subscriptions` exits 0 (madge is not a project dependency; npx fetches it); MRR test: an annual price counts one twelfth; allowance-job test: an annual user gets one reset per month, a second run in the same month is a no-op.
- **Blocked externally:** annual Stripe prices (parent spec).

### R2 — One entitlement rule in the application
- Export `ENTITLED_STATUSES = ["active","trialing","past_due"] as const` beside the catalogue. `getUserSubscription` selects the governing subscription with the ordering of `20261022000250:155-164`. `admin/metrics` uses the constant. `AWAITING_ENTITLEMENT` (`stripe-service.ts:67-71`) is a different concept (statuses a webhook waits on) and gets a comment saying so, not a merge.
- Status unions (F-20) replaced by Stripe's 8-value status type.
- **Acceptance:** pgTAP asserts the function's entitled array equals a literal that a jest test also asserts against `ENTITLED_STATUSES`; route tests: a `past_due` user can cancel and downgrade; with two subscriptions, cancel targets the governing one.

### R3 — Upgrades apply once paid (needs D3)
- **Upgrade, defined:** the new tier ranks above the old in the pinned tier order, or the tier is the same and the interval goes month → year. Everything else is a downgrade. Tier order is pinned by a test asserting the SQL array (`20261022000250:88-89`), the TS union and the profiles CHECK agree (F-17).
- Upgrade call: `proration_behavior: "always_invoice"`, `payment_behavior: "pending_if_incomplete"`, `expand: ["latest_invoice"]` (`node_modules/stripe/types/SubscriptionsResource.d.ts:1841,1071`). Downgrade: `create_prorations`, applied at once.
- Refuse an upgrade while the subscription is `past_due`: 409 `{ "error": "payment_overdue" }`. Cancel and downgrade stay allowed.
- Response shapes: applied → 200 as today; pending → 202 `{ "status": "pending_payment", "invoiceUrl": <latest_invoice.hosted_invoice_url> }`. Web and mobile send the user to that Stripe-hosted page, which handles 3DS and a declined card; both show "Upgrade waiting for payment" until the webhook applies it. Mobile DTO updated in `mobile-app/src/services/api/types.ts`.
- Webhook handles `customer.subscription.pending_update_applied` and `customer.subscription.pending_update_expired` through the sync. Refuse the change when `collection_method` is not `charge_automatically` (Checkout is card-only today: `stripe-service.ts:371,398`).
- **Allowance on upgrade** (ADR-0017 amendment proposed in ADR-0022): when the upgrade's proration invoice is paid, a new RPC `apply_upgrade_allowance(user, invoice_id, tier)` raises the period's total grant to the new tier's allowance: it adds the new tier's allowance minus everything granted this period (the renewal plus every earlier top-up), never less than zero, under the profile lock, idempotent on the invoice id; `period_end` unchanged.
- **Operator:** subscribe the webhook endpoint to the two events. Backout: unsubscribing is harmless, since `customer.subscription.updated` remains handled.
- **Down-migration:** drop `apply_upgrade_allowance`.
- **Acceptance:** tests that (a) a pending update leaves the profile tier unchanged; (b) `pending_update_applied` grants it; (c) a downgrade applies at once; (d) a `past_due` upgrade returns 409; (e) the 202 body carries the hosted invoice URL; (f) the allowance top-up runs once per invoice (pgTAP, replayed twice), and an upgrade → downgrade → upgrade cycle within one period grants no more than the higher tier's allowance in total; (g) the tier-order test.

### R4 — Reserve credits before the model (needs D1)
- **Inventory first:** a jest test lists every route under `src/app/api` that imports the model service layer (`aiml`, `ai-orchestrator`, and any service that calls them) and asserts each appears in a registry of charged routes, or in an explicit exemption list with a reason. Known today: `disputes/generate`, `credit-repair/goodwill`, `credit/analyze`, `ai/consensus`, `student-loans/strategy`, `voice/synthesize`. (`credit-repair/negotiate` builds its script from a template, `negotiation-service.ts:94-135`, and calls no model.)
- **Existing `deduct_credits` callers:** `ai/chat`, `trading/signals`, `trading/backtest`, `trading/orders`, `disputes/generate` (through `credit-service.ts`). `p_key` is added with `DEFAULT NULL`; a call without a key behaves exactly as today and records no reservation, so the four other callers are unchanged and their tests must pass untouched. Moving them to reservations is out of scope.
- **New migration:** `credit_reservations(key TEXT PRIMARY KEY, user_id, amount, from_purchased, period_key, refunded_at)`. `deduct_credits` gains `p_key`, records the split it already computes (allowance first, purchased last, per ADR-0017), and returns the existing result when the key repeats. New `refund_credits(p_key)`: restores the purchased part to `purchased_credits`; restores the allowance part only if `period_key` is still the current period (an allowance refunded after renewal would stack on the new one); sets `refunded_at`; a second call is a no-op. Both SECURITY DEFINER, `search_path = public, pg_temp`, EXECUTE to `service_role` only. Down-migration restores the previous `deduct_credits` signature and drops the table and function.
- Routes: validation and the 400/422 refusals of ADR-0019 stay first; then reserve (402 `{ "error": "insufficient_credits" }` on failure); then the model; on a model error, an empty body, or a `findBodyProblem` refusal, `refund_credits` and the existing 500. The compliance review is inside the same reservation. Shared helpers (F-22) move to `src/lib/letters`.
- Limiter: `rateLimit` from `src/lib/security/redis-rate-limiting.ts`, 10 per 15 minutes per user per route; 429 `{ "error": "rate_limited", "retryAfter": <seconds> }`. Without Redis it is per instance; the reservation, not the limiter, closes the money leak. Refund-on-refusal lets a user who steers the model into refusals get those attempts free; the limiter bounds that, and refunds are logged with the route and user for the ADR-0021 metric.
- Replace "still answers the letter when the credit deduction throws" with its opposite. Mobile handles 402 and 429 with their messages.
- **Acceptance:** against the local runtime (real RPCs, no ledger mock): N=5 parallel requests on a one-letter balance give 1 letter and 4 × 402; a model failure refunds once, a replayed refund changes nothing; a refund after a renewal restores only the purchased part; the 11th request in 15 minutes returns 429 (with the in-memory store in jest); the inventory test fails when a new model-calling route is not registered.

### R5 — Passkeys off until verified (needs D2; default applies at the deadline)
- The five routes (`webauthn/authenticate`, `authenticate/verify`, `register`, `register/verify`, `credentials`) return 404 `{ "error": "not_found" }` unless the `passkey_login` flag is on (it stays off). The two public entries leave `PUBLIC_ROUTES.ts:18-19`. `PasskeyLoginButton` and `PasskeyManagement` (`src/app/settings/security/page.tsx:96`) render nothing with the flag off.
- New migration: drop the `USING (true)` policy; `REVOKE ALL` on `webauthn_challenges` and `webauthn_credentials` from `anon` and `authenticated`; remove both from the `20261022000310` exception list and from `client_writes_test.sql`'s allow-list. Down-migration re-grants and recreates the policy as it was (documented, not expected to run).
- **Acceptance:** pgTAP: `anon` cannot select or delete `webauthn_challenges`; jest: each of the five routes returns 404 with the flag off; render test: settings security page shows no passkey section; `npm run audit:auth` and `npm run test:auth-negative` exit 0.

### R6 — Drift and the remaining owned LOWs
- `proactive-alert-engine.ts:526-544`: delete the subscription-price analyser and its tests (no price-history column exists).
- New migration: `record_freeze_status` with `SET search_path = public, pg_temp`. Down-migration: none needed beyond reverting the setting; the function body is unchanged.
- **Acceptance:** `grep -n "previous_amount" src/lib/ai/proactive-alert-engine.ts` prints nothing; the engine's remaining tests pass; the search_path assertion in `erasure_lock_order_test.sql` (or a new `freeze_status` pgTAP case) checks `record_freeze_status` and passes.

## 5. Order and dependencies

```
R0 ──► R1 ──► R2 ──► R3 (D3)
  └──────────────► R4 (D1)
R5 (D2) and R6 independent of the others; may run beside R1.
```

R0 first: every later slice's commit pipeline is red until it lands. R4 no longer depends on R1; its new credit costs are copy-neutral until R1 derives pricing copy from `CREDIT_COSTS`.

## 6. Done means

The parent spec's "Done means" applies unchanged, plus:
- pgTAP suites in `supabase/tests/` pass on the local runtime, including the new R2, R3, R4, R5, R6 cases.
- `npm audit --audit-level=high` result recorded (STATUS BANNER condition 6; not gated here).
- Changed lines on payment, auth and PII paths at 100% branch coverage (`.claude/rules/04-coverage.md`).
- One independent non-Claude review of the R3, R4 and R5 diffs together (CRITICAL profile).

## 7. Risks

| Risk | Mitigation |
|---|---|
| R3: Stripe expires a pending update after at most 23 h (Stripe docs, *Pending updates*, "Expired updates") or when a later update sends `items` | Handle `pending_update_expired`; the UI says the upgrade lapsed. |
| R3: a non-card payment method is added later | Collection-method check refuses the change; ADR-0022 revisit trigger. |
| R4: refund double-credits | `credit_reservations.refunded_at`; second call is a no-op; pgTAP replay test. |
| R4: refund stacks on a renewed allowance | Allowance part refunded only within the same `period_key`. |
| R1: `NEXT_PUBLIC_STRIPE_*` and `STRIPE_*` differ in a deployed env | Client code stops holding price IDs; check-env lists server vars only. |

## Revision History

| Date | Change |
|---|---|
| 2026-12-05 | Created from the three-reviewer team review at `93579cb`. |
| 2026-12-05 | Rev 2 after critic round 1 (REVISE REQUIRED, P0=1, P1=6): R4 rebuilt on a new `credit_reservations` table and keyed `refund_credits` (the ledger had no keyed refund, F-001); three more model routes added (F-002); R1 gains the ADR-0017 allowance schedule as a gate on annual (F-003); R3 defines upgrade, handles 3DS/declines via the hosted invoice page, refuses `past_due` upgrades, and tops up the allowance through an ADR-0017 amendment (F-004, F-005, F-007, F-009); R5 covers five routes and both components (F-006). P2 fixes: deadlines, per-ID LOW rows, acceptance for R0/R1/R4/R6, response shapes, rollback notes, fail-loud resolver. Citations corrected (update `ProrationBehavior` `:1841`; entitlement rule is ADR-0016 Amendments item 2; `TIER_CREDITS` from code). |
| 2026-12-05 | Rev 3 after critic round 2 (**APPROVE WITH CONDITIONS**, F-001..F-007 closed). Conditions fixed: `voice/synthesize` added to F-16, D1 costs and the R4 inventory (exemption list allowed with a reason); the upgrade top-up counts earlier top-ups, with an up/down/up replay test; R4 lists the existing `deduct_credits` callers and keeps them unchanged through `p_key DEFAULT NULL`. Accepted as is (P3): a lower tier moving month → year counts as a downgrade under R3's definition, so it applies at once with prorations; the customer is charged the prorated difference on the next invoice rather than up front. Revisit if annual plans launch with a large share of month → year switches. |
