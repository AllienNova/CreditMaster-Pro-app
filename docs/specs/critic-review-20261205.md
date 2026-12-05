# Team-Plan Critic Review — review-20261205 remediation plan

**Artifacts reviewed:** `docs/specs/review-20261205-remediation.md`; `docs/specs/adr/0021-ai-letters-charge-before-the-model.md`, `0022-plan-upgrades-apply-once-paid.md`, `0023-passkey-login-off-until-verified.md`; parent `docs/specs/review-1792706547-remediation.md`; accepted ADRs 0016, 0017, 0018, 0019 (0020 not read); evidence `docs/specs/evidence/review-20261205/{security,arch,quality}.md`, `tsc-20261205.log`, `jest-five-files-20261205.log`, `untracked.txt`.
**Code verification commands run:** `sed -n` reads of every file:line listed in §"Citation spot-check"; `grep` of `supabase/migrations/*` for `add_credits` / `deduct_credits` definitions; `grep` of `node_modules/stripe/types/{SubscriptionsResource,Subscriptions,Events}.d.ts` for `pending_if_incomplete`, `ProrationBehavior`, `pending_update`, `pending_update_applied/expired`; `awk` namespace lookup for SDK line numbers; `comm` of `src/app/api/**/route.ts` files that call the model vs. files that call `deductCredits`; `grep` for WebAuthn consumers and `docs/superpowers/auth-route-inventory.csv` rows.
**Date:** 2026-12-05
**Review status:** Stopped early at the coordinator's request. Items marked **not checked** below were not verified.

## Steelman

The plan does the hard thing first: it reproduces the red tree with fresh logs (tsc exit 1 with 24 errors, jest 19 failed / 171 passed, both match the logs) and puts R0 in front so every later slice has a working pipeline. It ties nearly every finding to an accepted ADR or to a named new ADR, it keeps the three product-level choices (D1 to D3) with the owner, each with a default and a fallback, and it correctly rules out a mock-only test for the money race (R4 asks for a real ledger RPC on the local runtime). ADR-0023 is well judged: it turns off a feature that does not work and closes a live anon-key leak, and it does not try to build passkeys inside a remediation.

## Dimension scorecard

| # | Dimension | Result | Evidence |
|---|---|---|---|
| 1 | Requirement coverage | WARN | All HIGH/MEDIUM reviewer findings are mapped. arch L3 (tier order in SQL, TS union and CHECK, nothing pinning them) is missing from the F-16..F-28 list (plan:45). F-16..F-28 has no per-ID table. |
| 2 | Dependency integrity | FAIL | R4's refund relies on an idempotent `add_credits` that does not exist for non-purchase sources (`20260501000000_credit_purchase_idempotency.sql:51-64,105-110`). R1 "annual end to end" omits ADR-0017's annual allowance schedule (`0017:35-36`). |
| 3 | Hidden assumptions | FAIL | "ledger RPC rejects a duplicate key" (plan:133) is false. "All plan checkouts are card-based today" (plan:132) has no cite (not checked). ADR-0022 assumes the user can finish 3DS but builds no path for it. |
| 4 | Vague language | WARN | "`madge --circular` (or equivalent grep)" (plan:75); "either use the constant or state in code why they differ" (plan:79); ADR-0022 revisit trigger "a handful per month". |
| 5 | Estimate sanity | WARN | No sizes at all. R4 hides a new SQL RPC and migration; R1 hides a scheduled job if annual is to work. |
| 6 | Critical path | PASS | R0 → R1 → R2 → R3 matches the code dependencies I read (R2's `getUserSubscription` change is on R3's path, `subscription-service.ts:148-157`). R4's dependency on R1 is copy-only and stated as such. |
| 7 | Risk completeness | FAIL | No risk rows for: refund RPC not existing; upgrade proration invoice renewing no credits (ADR-0017 premise change); a pending update on a `past_due` subscription (R2 makes that reachable); SCA/declined upgrade with no user path; breaking `PasskeyManagement` in settings. |
| 8 | ADR rigor | WARN | All three ADRs have Status, Date, Confidence, Alternatives with reasons, Consequences +/-, Revisit triggers. ADR-0022 Confidence "high" is miscalibrated (see F-005, F-006). ADR-0021 Decision is broader than its slice (F-003). Neither declares the accepted ADRs it amends (0017, 0019). |
| 9 | Contract completeness | WARN | No contract doc is expected (scoping is honest), but three response contracts change with no shape stated: plan route "pending payment", new 429 on two letter routes, 404 on WebAuthn routes. Mobile hand-mirrors DTOs (arch L9). |
| 10 | Smoke test reality | PASS | `tsc-20261205.log` ends `exit=1 secs=5` with 24 errors; jest log ends `exit=1 secs=1`, "19 failed, 171 passed, 190 total". "Not run" list is explicit (plan:20). |
| 11 | Security baseline | WARN | R5 closes H1/M1. R4 covers two of at least six model-calling routes with no charge or limiter (LLM10). Security H1's request to confirm `register/verify` binds `user_id` from the session is not mapped. |
| 12 | Rollback feasibility | WARN | No per-slice rollback. R5 and R6 add migrations (REVOKE, function replace) with no stated down path; R3 needs an operator webhook change with no backout note. |
| 13 | Operational readiness | WARN | ADR-0021's revisit trigger "refund volume above 5%" has no metric or query defined to measure it. No alert on `pending_update_expired` volume. |
| 14 | Out-of-scope discipline | PASS | Scoping to diff-review findings is stated (plan:5) and the deferrals to parent slices 10/11 exist in the parent spec. Passkey feature explicitly out of scope with its own future spec. |
| 15 | Open question hygiene | WARN | D1-D3 each have a default, a declined path and a stated blocking slice (plan:55). No decision deadline on any of them. |
| 16 | Reality check vs codebase | WARN | 20 of 22 citations checked match. Wrong: SDK `:909` is `SubscriptionCreateParams`' type (update's is `:1841`); "four WebAuthn routes" in `PUBLIC_ROUTES.ts`, where two are listed and five route files exist. |

**Tally:** P0=1 · P1=6 · P2=11 · P3=4 · WARN=10 · FAIL=3 · PASS=3

## Findings

### P0 — blocking

- **F-001** — R4's refund-once design depends on an idempotency key the ledger does not have; D1 is being asked on a false cost premise.
  - **Location:** plan:94-95 (R4), plan:133 (Risks), `adr/0021…md` Consequences/Negative.
  - **What's wrong:** The plan says the refund goes "through `addCredits` with an idempotency key derived from the request" and that the "ledger RPC rejects a duplicate key (ADR-0002 pattern)". `add_credits` is idempotent only on `p_payment_intent_id`, and only writes its sentinel when `p_source = 'credit_purchase'` (`supabase/migrations/20260501000000_credit_purchase_idempotency.sql:51-64, 84-104`). Any other source has no key at all (`:105-110`). `credit-service.ts:105-128` exposes no key except the purchase fulfilment triple. Using the purchase path for a refund would raise `purchased_credits` (which never expire, ADR-0017 decision 1) and write a fake `credit_purchases` revenue row. Using any other source cannot be made exactly-once and puts back allowance credits even when `deduct_credits` took purchased ones (`20261022000100…sql:82-95` records `from_purchased`), so a user loses non-expiring credits on every refund across the split.
  - **Fix:** R4 must add a new SECURITY DEFINER RPC (for example `refund_credits(user, deduct_txn_id)`) that reverses the exact allowance/purchased split of one recorded deduction, keyed by a unique index on the reversed transaction, service_role only, with a pgTAP test. `deduct_credits` must return the transaction id. Add the migration and its rollback to R4, correct ADR-0021's Consequences and the Risks row, and restate the cost of D1 to the owner.

### P1 — high

- **F-002** — ADR-0021's decision covers "every route that calls the model on a user's behalf", but R4 covers two. **Location:** `adr/0021…md` Decision; plan:90-95. **Evidence:** model calls with no `deductCredits` and no `rateLimit` in `src/app/api/ai/consensus/route.ts:44`, `src/app/api/credit-repair/negotiate/route.ts:176`, `src/app/api/credit/analyze/route.ts:39`, `src/app/api/student-loans/strategy/route.ts:69` (`voice/synthesize` matched the search too, not inspected). **Fix:** either narrow the ADR to the two letter routes and list the others as deferred with an owner, or list them in R4.
- **F-003** — R1 builds annual billing "end to end" without the monthly allowance schedule that ADR-0017 assigns to the same parent slice. **Location:** plan:67-76; `adr/0017…md:35-36` ("Slice S10 needs a monthly schedule for annual plans") and `:63`. **What's wrong:** once the owner sets `STRIPE_*_ANNUAL_PRICE_ID`, annual subscribers get one paid invoice a year and so one allowance renewal a year. **Fix:** add the schedule to R1, or make "annual stays off until the schedule exists" an acceptance test.
- **F-004** — ADR-0022 rejects `error_if_incomplete` because a 3DS payment "fails the change outright instead of letting the user complete it", but R3 builds no way to complete it. **Location:** `adr/0022…md` Alternatives row 2; plan:87-88. **What's wrong:** the plan route only reports "pending payment"; it returns no hosted invoice URL or client secret, so a payment needing action or a declined card sits until Stripe expires the update. Acceptance has no declined or `requires_action` case. **Fix:** specify what the route returns for each outcome (paid, requires action, declined) and test each, or adopt `error_if_incomplete` and re-justify.
- **F-005** — ADR-0022 overturns a premise recorded in accepted ADR-0017 without amending it, and D3 omits the credit consequence. **Location:** `adr/0017…md:30` ("Plan changes use `proration_behavior: create_prorations`, so no paid invoice arrives mid-period today") and `:34`; `adr/0022…md` Related lists only ADR-0016. **What's wrong:** with `always_invoice` a paid proration-only invoice arrives mid-period and, by ADR-0017's rule, renews nothing. A user who pays for an upgrade gets the new tier and keeps the old credit allowance until the next period. That may be acceptable, but it is a billing-semantics choice the owner is not shown. **Fix:** add it to D3 and ADR-0022 Consequences; amend ADR-0017; add a test that pins whichever behaviour is chosen.
- **F-006** — R5's scope does not match the code, and the settings page will break. **Location:** plan:52, plan:98-101; `adr/0023…md` Decision. **Evidence:** `PUBLIC_ROUTES.ts:18-19` lists two WebAuthn routes, not four; `docs/superpowers/auth-route-inventory.csv:53-57` lists five route files (`authenticate`, `authenticate/verify`, `credentials`, `register`, `register/verify`). R5 hides `PasskeyLoginButton` but not `PasskeyManagement`, mounted at `src/app/settings/security/page.tsx:96`, which calls the register and credentials routes. Revoking all from `authenticated` affects the `credentials` route, which the inventory records as a session (`getUser`) read. Security H1's ask to check that `register/verify` binds `user_id` from the session is not mapped. **Fix:** name all five routes and their flag behaviour, hide `PasskeyManagement`, add an acceptance check that `/settings/security` renders with the flag off, and map the register/verify item.
- **F-007** — R3 branches on "upgrade" versus "downgrade" with no definition, and the finding that would pin the order was dropped. **Location:** plan:84; arch.md L3 is absent from plan:45. **What's wrong:** tier order lives in SQL (`20261022000250:88-89`, per arch, not re-checked), the TS union and the profiles CHECK, with no test tying them together. Monthly↔annual switches, same-tier interval changes and equal prices are undefined. **Fix:** define the rule (tier order first, price as tiebreak, or price only), pin tier order with the arch L3 test inside R3, and add the interval cases to acceptance.

### P2 — medium

- **F-008** — No decision deadlines on D1-D3 (plan:47-55). R3, R4 and R5 can stall indefinitely, and R5 closes a live anon-key leak (security M1). Add a date to each and say what happens when it passes (for example, D2 defaults to "off").
- **F-009** — R2 makes plan changes reachable for `past_due` users (plan:81); R3 never says whether a pending update on a `past_due` subscription is allowed or refused. Add a rule and a test.
- **F-010** — ADR-0021 changes ADR-0019's ordering ("before any credit is checked", "nothing is charged or saved", `adr/0019…md:19,28,29`) without stating that it amends ADR-0019.
- **F-011** — R6 has no Acceptance line (plan:103-106), although it adds a SECURITY DEFINER migration and deletes an analyser and its tests.
- **F-012** — R0 acceptance does not check F-02: no `git status --porcelain` assertion that the untracked test directories in `untracked.txt` are staged (plan:64-65).
- **F-013** — R4 acceptance has no rate-limit test (plan:95), and the limiter falls back to a per-process map without Redis (`adr/0021…md` revisit trigger 2).
- **F-014** — R1 acceptance allows "or equivalent grep" for cycles (plan:75). A grep will not see the `await import` edges that hide these cycles. Name `madge --circular` (or `dpdm`) on the four modules and record the exit code.
- **F-015** — The server catalogue falls back to placeholder price ids (`stripe-service.ts:217` `process.env.STRIPE_FAMILY_PLUS_PRICE_ID || "price_family_plus"`, same pattern on other tiers). The R1 resolver should fail loudly (FND-018 rule), and acceptance should cover an unset env var.
- **F-016** — F-16..F-28 claims 13 IDs but gives no per-ID row (plan:45). I count 14 distinct items in the parenthetical and reviewer reports, and arch L3 is missing. Give each ID a row.
- **F-017** — New response shapes are unspecified: plan-route "pending payment", 429 on the letter routes, and 404 on WebAuthn routes. Mobile hand-mirrors DTOs (arch L9), so name the shapes and the mobile handling.
- **F-018** — There are no per-slice rollback notes, and R5/R6 migrations have no down path. The R3 operator step (webhook events) has no backout note.

### P3 — low

- **F-019** — SDK citation `SubscriptionsResource.d.ts:909` sits in the create-params namespace. The update `ProrationBehavior` is at `:1841`. The values are the same, so only the citation is wrong.
- **F-020** — F-08 and ADR-0022 cite "ADR-0016 decision 2" for the entitled statuses. That rule is in ADR-0016's Amendments, item 2 (`adr/0016…md:47`). Decision 2 is the webhook routing on `kind`.
- **F-021** — F-06 says "ADR-0017 (`TIER_CREDITS` is the ledger's source)". ADR-0017 never names `TIER_CREDITS`. The fact comes from the code (arch M3), not from the ADR.
- **F-022** — ADR-0022's revisit trigger "exceed a handful per month" has no number.

## Things the plan does not address but should

- **Refund accounting across a renewal.** A deduction before `reset_monthly_allowance` and a refund after it adds credits on top of the new allowance. The new refund RPC (F-001) should state the rule.
- **Metric for ADR-0021's 5% refund trigger.** Without a defined query or dashboard, the trigger can never fire.
- **Abuse of refund-on-failure.** A user who can steer the model into a `findBodyProblem` rejection gets the generation free. Rate limiting bounds it, but the plan should say so.

## Hidden assumptions

- "Ledger RPC rejects a duplicate key" (plan:133): false. See F-001.
- "All plan checkouts are card-based today" (plan:132): **not checked**. Verify the Checkout `payment_method_types` / dashboard setting before relying on it.
- "Sync is unchanged" (plan:85): true for the item price (`subscription-service.ts:357,369` verified). Not checked: whether `customer.subscription.updated` also fires on apply, which would make the two new events redundant but harmless.
- "Stripe voids a pending update after 23 h" (ADR-0022): the SDK confirms `pending_update.expires_at` exists (`Subscriptions.d.ts:719-728`). The 23-hour figure was **not checked** against Stripe docs.

## Vague language found

- plan:75: "`madge --circular` (or equivalent grep)". Replace with a named tool and an exit code.
- plan:79: "either use the constant or state in code why they differ". Pick one for each of `admin/metrics` and `AWAITING_ENTITLEMENT`. `AWAITING_ENTITLEMENT` (`stripe-service.ts:67-71`) is a different concept and should be documented, not merged.
- ADR-0022 revisit trigger "a handful per month". Give a number.

## ADR-by-ADR review

| ADR | Missing fields | Confidence calibration | Revisit triggers present? | Verdict |
|---|---|---|---|---|
| 0021 | None structurally. Does not declare that it amends ADR-0019. | "high on the defect" holds (`generate/route.ts:228,257-264,464-471` verified). "medium on the refund policy" is too high given F-001: the mechanism it assumes does not exist. | Yes, 3. The 5% trigger has no metric. | REVISE (F-001, F-002, F-010) |
| 0022 | None structurally. Related omits ADR-0017, which it changes. | "high" is miscalibrated: the SCA path, the credit consequence and `past_due` are unresolved. | Yes, 3. One is vague. | REVISE (F-004, F-005, F-007, F-009) |
| 0023 | None. | "high" is fair on the defect (verify route comment at `:111-114`, policy at `20260204000001:78-82`, exception at `0310:23-24`, all verified). | Yes, 2. | APPROVE WITH CONDITIONS (F-006) |

## Contract-by-contract review

No contracts are in scope. This is honest for an audit of a diff review, and the parent run's artifacts exist. The changed response contracts (F-017) need shapes in the slice text instead.

## Finding-mapping audit (reviewer reports → plan)

| Reviewer item | Plan |
|---|---|
| security H1, M1 | F-12, F-13 → R5 (register/verify binding check not mapped, F-006) |
| security M2, M3, M4 | F-10, F-11, F-09 |
| security L1 | F-15 |
| security L2, L3 | F-16..F-28 (prompt delimiters, X-Forwarded-For) |
| security L4 | withdrawn (plan:22; `git diff 0606d4c` claim **not checked**) |
| arch H1, H2, M1-M6 | F-03, F-04, F-05, F-08, F-06, F-07, F-14, F-10 |
| arch L1, L2, L4, L6, L7, L8, L9 | F-16..F-28 |
| **arch L3** (tier order unpinned) | **missing** (F-007, F-016) |
| quality H1, M1, M2, M3 | F-01, F-08, F-02, F-06 |
| quality L1-L4 | F-16..F-28 (picker/form, `discharged`, `withDeadline`) |

## Citation spot-check (working tree)

Matched: `pricing/page.tsx:16-17, 206-211, 289-294`; `stripe-service.ts:67-71, 133-232, 300-317`; `subscription-service.ts:79, 357, 369`; `billing/subscription/page.tsx:238`; `disputes/generate/route.ts:228, 245-247, 257-264, 464-471`; `goodwill/route.ts:251-263`; `ai-orchestrator.ts:267-270`; `credit-service.ts:76-103`; `PUBLIC_ROUTES.ts:18-19`; `20260204000001:78-82`; `20261022000310:23-24`; `SubscriptionsResource.d.ts:1071`; events `Events.d.ts:95-96`.
Wrong: `SubscriptionsResource.d.ts:909` (F-019); "four WebAuthn routes" (F-006).
**Not checked:** `admin/stats/route.ts:24-31`, `admin/analytics/route.ts:132-139`, `admin/metrics/route.ts:13-23,107`, `20261022000250:91,155-164`, `proactive-alert-engine.ts:526-544`, `20261023000000:72`, `src/app/page.tsx:929`, `privacy/delete/route.ts:35`, `redis-rate-limiting.ts:30,220`, `20261022000251:13-16`, the "225 changed files / 74 untracked" counts, and ADR-0020.

## Verdict

**REVISE REQUIRED** — 1 P0 and 6 P1. The R4 refund mechanism the owner is asked to approve does not exist in the ledger, and ADR-0021 and ADR-0022 each claim more than their slices build or leave unstated changes to accepted ADRs 0017 and 0019. The revision is local: R0, R2 and R6 have no finding that blocks them and can start now. R1, R3, R4 and R5 need the text fixes below before they start.

## Required next actions (in order)

1. Rewrite R4 and ADR-0021 around a new keyed `refund_credits` RPC that reverses the exact deduction split (F-001). Narrow or extend the "every route" decision (F-002), and re-present D1.
2. Add ADR-0017's annual allowance schedule to R1, or make it an explicit gate for turning annual on (F-003).
3. Revise ADR-0022 and R3: the SCA and declined outcomes (F-004), the credit consequence and the ADR-0017 amendment (F-005), the upgrade definition with the arch L3 tier-order test (F-007), and `past_due` (F-009). Recalibrate Confidence.
4. Fix R5's route list, hide `PasskeyManagement`, map the register/verify check, and add a settings-page acceptance (F-006).
5. Add decision deadlines to D1-D3 (F-008), acceptance for R6 (F-011), and the P2 acceptance fixes (F-012 to F-015).

## Risks accepted (per the 3-round cap)

None. This was a single round, stopped early. Unchecked items are listed above.

## Round 2 — 2026-12-05

Verification only, against plan rev 2 and the revised ADR-0021, ADR-0022 and ADR-0023. Scope: whether F-001 to F-007 are closed. Commands run: reads of the revised plan and ADRs; `sed -n` of `stripe-service.ts:366-400`, `20261022000250_subscription_sync_fenced_and_atomic.sql:86-92`, `tier-mapping.ts:14-32`, `negotiation-service.ts:94-135`; `grep` of `node_modules/stripe/types/Invoices.d.ts` (`hosted_invoice_url`, `:279`), `credit-costs.ts` (`dispute_letter_single: 50` `:9`, `credit_analysis: 12` `:11`), `voice/synthesize/route.ts`, and ADR-0023.

| Finding | Status | Reason |
|---|---|---|
| F-001 refund mechanism | **CLOSED** | R4 (plan:112) adds a `credit_reservations` table keyed by request, a `deduct_credits` that records the allowance/purchased split, and a keyed `refund_credits` that returns each part to its own bucket. The allowance part is restored only within the same `period_key`. It is service_role only and has a down-migration. ADR-0021 Context 4 now states the gap, and the Alternatives table rejects refunding through `add_credits` for the right reason. Acceptance (plan:116) covers the parallel race, a replayed refund and a refund after renewal, all against real RPCs. |
| F-002 "every route" vs two routes | **CLOSED** (P2 residual) | The decision now comes with an inventory test that fails on any unregistered model-calling route (plan:111, 116). Correction to round 1: `credit-repair/negotiate` does **not** call a model; `generateNegotiationScript` builds its output from a template (`negotiation-service.ts:94-135`), so I was wrong to list it. Residual P2: `voice/synthesize/route.ts:15,75-76` calls `aiml.generateSpeech` (paid TTS) with no charge. The inventory test will catch it, but D1 gives it no cost and no exemption rule. Name it in D1 or record an exemption. |
| F-003 annual allowance schedule | **CLOSED** | R1 item 7 (plan:90) adds the monthly job and gates annual on it. The allowance-job test is in acceptance (plan:91). |
| F-004 SCA/declined path | **CLOSED** | Upgrades now return 202 with `latest_invoice.hosted_invoice_url`, and the client sends the user to the hosted invoice page (plan:103). `hosted_invoice_url` exists in the SDK (`Invoices.d.ts:279`). Acceptance (e) tests it. ADR-0022's rationale for rejecting `error_if_incomplete` now matches what gets built. |
| F-005 ADR-0017 premise / upgrade credits | **CLOSED** (P2 condition) | ADR-0022 Context 5 and its "Amendment to ADR-0017" state the premise change. `apply_upgrade_allowance` grants once per invoice under the profile lock (plan:105), with acceptance (f). Condition (P2): "the allowance already granted this period" must be cumulative, top-ups included. Otherwise an up/down/up cycle, where the second proration invoice is paid from the customer-balance credit the downgrade created, grants a second top-up with no new money. Add that cycle to the (f) pgTAP case. |
| F-006 R5 route/component scope | **CLOSED** | The plan (plan:119) and ADR-0023 decision (`0023:20`) name all five routes and both components, including `settings/security/page.tsx:96`. The render test is in acceptance (plan:121). The register/verify check is recorded as F-30 and in ADR-0023 `:48`. |
| F-007 upgrade definition / tier order | **CLOSED** (P3 residual) | The rule is "higher tier, or same tier month→year" (plan:100), with a tier-order test across SQL, TS and CHECK. The cited lines match: `20261022000250:88-89`, `tier-mapping.ts:16-31`. Residual P3: a lower tier with month→year counts as a downgrade and so applies at once under `create_prorations`. Stripe bills an interval change immediately, so the subscription can sit `past_due` while still entitled. The exposure is bounded because the tier only goes down. |

Other new citations checked: `stripe-service.ts:371` (plan Checkout, `payment_method_types: ["card"]`) and `:398` (pack Checkout, card) match. `SubscriptionsResource.d.ts:1841` is the update namespace, now correctly cited.

No new P0 or P1 came up in the limited reading I did. Not checked: whether a `passkey_login` flag mechanism already exists; how the other `deduct_credits` callers (`ai/chat`, the trading routes) take the new `p_key` parameter. R4 must cover the second, or the signature change breaks them.

**Round 2 verdict: APPROVE WITH CONDITIONS.** F-001 to F-007 are closed (P0=0, P1=0). The conditions are tracked in the slices:
1. D1 names a cost or a recorded exemption for `voice/synthesize` (F-002 residual).
2. R3's allowance-top-up pgTAP test covers an up/down/up cycle within one period (F-005 condition).
3. R4 lists every existing `deduct_credits` caller that must pass `p_key` (not checked).
