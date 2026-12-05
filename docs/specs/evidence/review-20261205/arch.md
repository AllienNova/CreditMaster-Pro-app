# Architecture review: uncommitted working tree vs HEAD 93579cb

Reviewer: arch (read-only). Scope: ADRs 0016-0020 conformance, dependency direction, duplication, deleted-module references, pricing vs tier-mapping, migrations vs RPC callers.

Counts: CRITICAL 0 | HIGH 2 | MEDIUM 6 | LOW 9

---

## HIGH

### H1. The pricing page sells annual billing, but nothing can buy it. CONFIRMED
- `src/app/pricing/page.tsx:16-17`: `billingCycle` defaults to `"annual"`.
- `src/app/pricing/page.tsx:137-140,206-211`: shows the annual per-month price and "$X billed annually (save $Y)".
- `src/app/pricing/page.tsx:289-294`: the CTA sends `/auth/signup?plan=<id>` and drops the billing cycle.
- `src/lib/pricing.ts:41,124-281`: declares `annualPriceId` from `NEXT_PUBLIC_STRIPE_*_ANNUAL_PRICE_ID`. No server code reads it (grep `annualPriceId` matches only pricing.ts).
- `src/lib/payment/stripe-service.ts:133-232`: `SUBSCRIPTION_PLANS` holds only `interval: "month"` entries, and `checkout/route.ts:26` accepts only those price IDs.
- **Consequence:** By default, a visitor sees a discounted annual price and is then billed monthly at list price. This is a price claim on the money path, the same class of problem 677bc68 gated. If someone later creates an annual price in Stripe and attaches it, `tierFromPriceId` throws and `invoice.paid` retries indefinitely.
- **Fix:** Pick one. (a) Remove the annual toggle and `annualPrice`/`annualPriceId` until annual plans exist. (b) Add annual entries to the server catalogue (`interval: "year"`; plan-lookup.ts:37-40 and ADR-0018 #5 already handle a twelfth), carry the cycle through signup to checkout, and add a test that every price the page can sell resolves in `SUBSCRIPTION_PLANS`.

### H2. Two plan catalogues. The server one is rendered with the retired marketing claims. CONFIRMED
- `src/lib/pricing.ts:115-301` (client copy, `NEXT_PUBLIC_STRIPE_*` price IDs) and `src/lib/payment/stripe-service.ts:133-232` (server, `STRIPE_*` price IDs). `plan-lookup.ts:14-18` itself documents that the two env sets "can hold different values".
- `SUBSCRIPTION_PLANS.features` still lists "Unlimited AI-powered disputes", "Bill negotiation (no success fees!)", "Dedicated account manager", "Monthly family financial review call", "API access for integrations", "Priority everything (1-hour response)" and "Credit score from 1 bureau" (stripe-service.ts:140-230). pricing.ts was rewritten to remove exactly these claims.
- Those features reach users: `GET /api/payment/billing` returns `plans: SUBSCRIPTION_PLANS` (`src/app/api/payment/billing/route.ts:12`), and `src/app/billing/subscription/page.tsx:61,238` renders `plan.features`. `src/app/billing/page.tsx:70,186` is PLAUSIBLY the same path (`activePlan.features`).
- **Consequence:** The claims gate passes on /pricing while /billing/subscription shows unsupported claims to signed-in users. Prices and names also live in both places, so they will drift.
- **Fix:** Move to one catalogue module with no Stripe SDK import (e.g. `src/lib/payment/plan-catalog.ts`): id, name, monthly price, interval, server price ID. `pricing.ts` keeps display copy only and keys it by plan id. Drop `features` from the server plan, or derive it from `pricingTiers`.

---

## MEDIUM

### M1. Import cycles hidden by dynamic import. CONFIRMED
- `tier-mapping.ts:14` imports `stripe-service` statically, and `stripe-service.ts:795` imports `./tier-mapping` dynamically.
- `subscription-service.ts:15` imports `stripe-service` statically, and `stripe-service.ts:634-635,797-798` imports `subscription-service` dynamically.
- **Why it matters:** The source of truth for tiers depends on a ~1,100-line Stripe SDK wrapper only because `SUBSCRIPTION_PLANS` lives there. The `await import` calls are working around cycles, and any future static import closes a cycle that breaks at module load (TDZ on `SUBSCRIPTION_PLANS`).
- **Fix:** Same as H2: extract the catalogue. `tier-mapping` and `plan-lookup` then depend on the catalogue only.

### M2. The entitlement rule is defined four ways. CONFIRMED (first consequence), PLAUSIBLE (second)
- SQL: `v_entitled = active, trialing, past_due` (`20261022000250:91`).
- `subscription-service.ts:79` (`getUserSubscription`): `active, trialing`.
- `admin/metrics/route.ts:107-109`: `active` only.
- `stripe-service.ts:67-71` (`AWAITING_ENTITLEMENT`): its own set.
- **Consequence 1:** A `past_due` user still holds Pro (the profile says so) but gets "No active subscription found" from `cancelSubscription` and `changeSubscriptionPlan` (`subscription-service.ts:128-131,148-151`). They cannot cancel the plan they are being dunned for.
- **Consequence 2:** `getUserSubscription` returns the newest-created subscription (`:80-82`), not the governing one the SQL picks (`250:155-164`). A user with two subscriptions can have the wrong one canceled or changed.
- **Fix:** Export one `ENTITLED_STATUSES` constant next to the catalogue, use it in the service, and test it against the SQL array. Select the governing subscription the way the RPC orders them.

### M3. The credit allowance has four sources. CONFIRMED
- `TIER_CREDITS` (`src/lib/credits/credit-costs.ts:65-72`) is what the ledger grants.
- `pricing.ts`: `creditsPerMonth` literals and `creditAllowanceSummary(500 | 5000 | ...)` literals (`:128,137,162,172,...`), `comparisonFeatures` strings `"500"`, `"~33"`, `"~10"` (`:355-378`), and `limits.disputes` / `limits.aiChatMessages` (`:129-293`).
- `src/app/page.tsx:929`: `Math.floor(500 / CREDIT_COSTS.chat_message)`.
- The comment at `pricing.ts:81-84` says the copy is "derived ... so it can never drift", but only the per-action costs are derived.
- **Fix:** Use `creditsPerMonth: TIER_CREDITS[id]` and build the comparison rows and `limits` from `TIER_CREDITS` and `CREDIT_COSTS`.

### M4. Plan prices are duplicated, so MRR is computed three ways. CONFIRMED
- Prices: `SUBSCRIPTION_PLANS.price`, `pricingTiers.priceNumber`, `admin/stats/route.ts:24-31` `PRICE_MAP`, `admin/analytics/route.ts:132-139` `priceMap`.
- This diff moves `admin/metrics` to the catalogue (`plan-lookup`), as ADR-0018 #5 requires. `stats` and `analytics` still use their hardcoded maps, and they ignore interval, so an annual price would count 12x.
- **Fix:** Route all three through one `monthlyCents(priceId)` helper (now at `metrics/route.ts:13-23`, moved into lib).

### M5. A missed caller of the ADR-0018 split. CONFIRMED
- `src/lib/ai/proactive-alert-engine.ts:526-544` reads `name`, `amount` and `previous_amount` (merchant-subscription semantics) from the billing table `subscriptions`. `20261022000300:106-109` drops those tracker columns from `subscriptions`, and `previous_amount` exists in neither table.
- **Consequence:** The alert can never fire, and it treats the user's Fynvita plan as a merchant subscription. That is the conflation ADR-0018 context #4 describes.
- **Fix:** Read `tracked_subscriptions` through `subscription-cancellation-service` (the service-role path ADR-0018 #3 mandates), or delete the analyzer until a price-history column exists.

### M6. The letter charge's outcome is ignored, and the charge happens after a model call. CONFIRMED in code, consequence PLAUSIBLE
- `src/app/api/disputes/generate/route.ts:257-264,464-471`: the routes call `deductCredits` and ignore its `success` field (`credit-service.ts:98-102` returns `success:false` when the balance is short). They log and swallow any throw. The only gate is `checkSufficientCredits` at `:68-70`, before the model call.
- **Consequence:** Concurrent requests on one letter's balance all pass the check and all receive a letter. A failed deduction is free. This pattern was carried over from HEAD, and the new tests assert it ("still answers the letter when the credit deduction throws"). It conflicts with the typed-error/no-swallow convention and with ADR-0017's ledger being the authority.
- **Fix:** Reserve with `deduct_credits` before the model call and refund on body-check failure, or at least treat `success:false` as 402. Owner decision, since the fail-open was deliberate.

---

## LOW

- **L1** `src/app/credit-repair/page.tsx:149` and `src/app/credit-repair/cards/page.tsx:108,340` still link to the deleted `/credit-repair/disputes` page and reach `/disputes/new` only through `next.config.js:172-176`. Link directly. CONFIRMED.
- **L2** `src/lib/credits/credit-reset.ts:19` `TIER_CREDITS[tier] ?? TIER_CREDITS["free"]` falls back silently, against FND-018's fail-loud rule. It is unreachable today because the caller passes `tierFromPriceId` output, but a new tier missing from `TIER_CREDITS` would renew at 500. Throw instead. CONFIRMED.
- **L3** Tier order appears in SQL (`20261022000250:88-89`), in the TS union (`tier-mapping.ts:16-31`) and in the profiles CHECK. Nothing ties them together. A test asserting `VALID_TIERS` equals the SQL array would. PLAUSIBLE (I did not read `subscription_sync_test.sql` in full).
- **L4** Stale 4-value status unions: `auth-service.ts:44`, `stripe-service.ts:116`, and `subscription-service.ts:38-42` (exported, no importers). `20261022000200` now mirrors all 8 Stripe statuses (`supabase/types.ts:29`), so these types misstate the data. CONFIRMED.
- **L5** `20261023000000_freeze_status_forward.sql:71-72` recreates the SECURITY DEFINER `record_freeze_status` with `SET search_path TO 'public'` (pg_temp implicitly first). `20261022000251:13-16`, in the same diff, says SECURITY DEFINER functions must search pg_temp last. EXECUTE is service_role only, so exposure is low. Use `public, pg_temp`. CONFIRMED.
- **L6** `Bureau` is defined in `src/types/credit-bureau.ts:7`, in `src/lib/disputes/dispute-service.ts:33`, and as `BUREAUS` in `generate/route.ts:142`. `CreateDisputeForm.tsx:6` and `ReportItemPicker.tsx:14` import it from a server service module. Use `import type` from `@/types/credit-bureau`. CONFIRMED.
- **L7** `generate/route.ts:63,83-96,185-201` and `goodwill/route.ts:169-194,215-232` duplicate `badRequest`, `profileIncomplete` and the date and account-digit checks, with different wording ("address" vs "mailing address") and different envelopes (`{success:false,error}` vs `{error}`). Two copies, below the 3x extraction bar. Worth unifying in `src/lib/letters` before a third letter route lands.
- **L8** The three body generators in `ai-orchestrator.ts` (`:262-279`, `:331-345`, `:377-391`) repeat the chat-then-empty-check tail. The goodwill generator returns `string` and the other two return `{body, model}`. A private `writeBody(model, messages, kind)` would remove this.
- **L9** The `src/lib/disputes/dispute-service.ts:10` header still advertises "Template-based letter generation", which this diff removed. The mobile DTO types (`mobile-app/src/services/api/types.ts:163-212`) are hand-mirrored from `strategy-dto.ts` and `template-dto.ts`. They match today; the drift risk is the known parity pattern.

---

## Checked and clean
- **Dependency direction:** no `src/lib` file imports from `src/app` (grep `@/app/` in src/lib: 0).
- **Deleted modules:** `DisputeAccelerator.tsx` and `letter-templates.ts` have no live importers. The only hit is a comment at `template-dto.ts:13`.
- **ADR-0019 order** in AI and strategy modes: validate, then profile 422, then identifying-text 400, then credit 402, then model, then `findBodyProblem`, then compose, then charge (`generate/route.ts:203-276,412-483`). The compliance review reads the body only (`:244-247`).
- **redactPII** is applied to every user value bound for the model: `ai-orchestrator.ts:241-252,313-317,364-366`.
- **ADR-0020:** recipient refusal both ways (`generate/route.ts:390-410`); frame keys filled on the server, blank optional lines dropped (`:298-346`); one template catalogue behind the DTO; mobile builds its forms from the DTO (`use-strategy.tsx:92-103`, `use-template.tsx:111-125`).
- **Lock order** is profile first everywhere: `20261022000250:103`, `20261022000251:313`, `20261022000252:83-99`.
- **RPC signatures match their callers:** `credit-service.ts:161-167` with `252:52-58`; `subscription-service.ts:301-303,363-375` with `250:58-78`. EXECUTE is revoked from anon and authenticated on all new functions.
- **ADR-0001:** the in-place edits to `20260921000000` were reverted and moved forward into `20261023000000`, guarded with an existence check.
- **ADR-0018 #3:** the tracker is reached through `supabaseAdmin` only (`subscription-cancellation-service.ts`). No client code touches `tracked_subscriptions`.
- **Paper trading:** order rules are shared by the engine and the route (`paper-order-rules.ts`, `PaperTradingEngine.ts:41`, `orders/route.ts:14-35`). No mobile copy of them.
- **Browser bundle:** `ai-letter-client.ts` pulls only `letter-parts`, then `input-validation`, which has no imports and no env reads.
