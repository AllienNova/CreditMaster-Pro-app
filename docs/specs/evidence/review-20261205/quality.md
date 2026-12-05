# Quality review: uncommitted tree vs HEAD 93579cb

Reviewer: quality. Read-only. Commands run (all from repo root unless noted):

- `npx jest src/lib/payment src/lib/credits src/lib/subscriptions src/lib/disputes src/lib/credit-repair src/lib/trading/paper src/lib/__tests__/ai-orchestrator.test.ts` -> 3 suites FAIL, 17 tests fail, 1074 pass.
- `npx jest src/app/api/credit-repair` -> 2 suites FAIL (integration, performance), 2 tests fail, 203 pass.
- `npx tsc --noEmit -p .` -> 24 errors, all in 5 test files (listed below). CLAUDE.md claims 0 at tip.
- `cd mobile-app && npx jest src/store src/services/api src/components/__tests__/BiometricGate.test.tsx src/__tests__/screens` -> 135 suites, 1760 tests, all pass.
- `cd mobile-app && npx tsc --noEmit -p .` -> 0 errors.

Counts: CRITICAL 0, HIGH 1, MEDIUM 3, LOW 4.

## HIGH

### H1. Source APIs were removed but their tests were not: tsc red (24 errors), jest red (19 failing tests) — CONFIRMED
Production code deleted `AIOrchestrator.generateDispute` + `DisputeGenerationInput` (src/lib/ai-orchestrator.ts), `DisputeService.generateDisputeLetter` (src/lib/credit-repair/dispute-service.ts), `disputesDbService.createDispute` (src/lib/credit-repair/db/disputes-db-service.ts), and the credit-repair disputes route `POST`. Five test files still call them and are unchanged or only partly updated:

| File | tsc errors | failing jest tests |
|---|---|---|
| src/lib/__tests__/ai-orchestrator.test.ts (imports `DisputeGenerationInput` line 49; `generateDispute` describe lines ~640-729) | 10 | 9 (`orchestrator.generateDispute is not a function`) |
| src/lib/credit-repair/__tests__/dispute-service.test.ts (lines 274-324) | 4 | 4 |
| src/lib/credit-repair/db/__tests__/disputes-db-service.test.ts (lines 126-190) | 4 | 4 |
| src/app/api/credit-repair/__tests__/integration.test.ts (lines 76, 137, 196, 289) | 4 | 1+ suite FAIL |
| src/app/api/credit-repair/__tests__/performance.test.ts (lines 44, 176) | 2 | 1+ suite FAIL |

Impact: `npm run type-check` and `npm test` fail, so the quality gates in CLAUDE.md section 9 and the "16,195 pass / 0 fail" claim no longer hold on this tree. Not a runtime bug; the deletion looks deliberate (slice 9d, ADR-0019), but the commit would be red.
Fix: delete the dead describes/imports in the five files; if any test guarded behavior that moved (letter generation now lives in `generateDisputeLetterBody`), confirm ai-orchestrator.test.ts has equivalent cases for it (it was extended by ~370 lines, so likely) rather than just deleting. For the two API integration/performance tests, re-point them at `/api/disputes` + `/api/disputes/generate` or delete the cases the route no longer serves.

## MEDIUM

### M1. `getUserSubscription` only returns active/trialing, but the sync entitles past_due — PLAUSIBLE
src/lib/subscriptions/subscription-service.ts:~80 filters `.in("status", ["active","trialing"])`, while `applyFromStripe` docs say the profile keeps the plan for `active, trialing or past_due`. `cancelSubscription` and `changeSubscriptionPlan` both start from `getUserSubscription`, so a past_due user (the person most likely to want to cancel or switch to fix a failed card) gets "No active subscription found" while still holding the paid tier. Pre-existing filter, but this diff makes the two rules disagree in writing. Fix: include `past_due` in the filter, or document the exclusion and surface a distinct error.

### M2. Dispute catalogue removal has no replacement test for removed service surface — PLAUSIBLE
src/lib/disputes/__tests__/dispute-service.test.ts lost 61 lines. Traced: this is NOT dropped coverage. The tests covered `getAvailableTemplates`, `getTemplate`, `getRecommendedTemplates`, `createDisputeFromTemplate`, which were deleted from src/lib/disputes/dispute-service.ts in the same diff, and a grep finds no remaining caller of those or of `generateStrategyLetter`/`generateStrategyPrompt`/`findDisputeTemplate`. Template catalogue coverage now sits in src/app/api/disputes/templates/**/__tests__ and src/lib/prompts/__tests__ (untracked). Marking MEDIUM only because the replacement test dir is untracked: make sure it is staged with the commit, or the catalogue loses coverage.

### M3. Limits table in pricing.ts hardcodes values that the copy derives — CONFIRMED (drift risk, values currently correct)
src/lib/pricing.ts: `creditAllowanceSummary` derives chats/letters from `CREDIT_COSTS` ("can never drift"), but `limits.aiChatMessages` (33, 333, 1000, 1666, 2333, 3333) and `limits.disputes` (10..1000) are literals. I checked each against floor(credits/15) and floor(credits/50): all match today. If `chat_message` or `dispute_letter_single` changes, the plan-card copy and the limits object disagree. Fix: compute both from one helper.

## LOW

- L1. src/components/disputes/ReportItemPicker.tsx `useReportItems`: with `userId` undefined the effect returns early and the hook reports `loading` forever, with no failed state. CreateDisputeForm only renders it behind `user`, so unreachable today. PLAUSIBLE.
- L2. src/components/disputes/CreateDisputeForm.tsx `fileDispute`: guards double submit only by `disabled={loading}` after re-render; two clicks inside one tick could file twice. Also nothing blocks "Create Dispute" with an empty letter if the user clears the textarea in step 5 (server presumably validates). PLAUSIBLE.
- L3. src/app/api/credit-repair/disputable-items/route.ts (unchanged, but now feeds the picker): token `"charge"` matches "discharged" (bankruptcy), `"late"` matches any status containing those letters. Would offer discharged accounts as disputable. PLAUSIBLE.
- L4. mobile-app/src/store/authStore.ts `withDeadline`: after the 15 s deadline the abandoned `readSavedSession` keeps running and can still call `signOut()` (MFA step-up branch) behind a screen already showing "failed". Result is dropped by the `check !== sessionChecks` guard only for retries, not for the deadline case itself. PLAUSIBLE, edge.

## Areas checked and clean

- src/lib/payment/stripe-service.ts invoice.paid path: ordering (revenue ledger, then renewal, then email) is consistent; lookup error throws instead of reading as "no user"; owner disagreement records unattributed revenue then throws; `periodLine` pages the rest of the lines and throws on a missing price; `stripe.invoices.listLineItems`, `line.pricing.price_details.price`, `line.parent.subscription_item_details.proration`, `invoice.parent.subscription_details.metadata` all exist for stripe 19.1.0 / apiVersion 2025-09-30.clover (tsc clean on these). `AWAITING_ENTITLEMENT` retry logic is sound.
- subscription-link.ts: zod v4 `z.uuid()`, legacy-link fallback guarded by `!("kind" in metadata)`; no way for a client to forge a link (server writes it).
- subscription-service.ts: `.notIn` exists in postgrest-js 2.91.0; sync token taken before the Stripe read, single-price guard throws rather than guessing.
- credit-service / credit-reset: RPC outcome validated by type guard; unknown outcome throws; tier/period passed through. No dollars/cents issue.
- Checkout routes: `createCheckoutSession` callers (checkout, billing/plan) both updated to the object signature; no remaining caller of removed `reactivateSubscription` or the old 5-arg form; trial removal consistent with FND-021; return URLs from config.
- PaperTradingEngine: random-price fallback and fabricated Sharpe/drawdown/daily returns removed; every consumer of `profitFactor` handles null (src/app/trading/paper/page.tsx); win rate now divides by closed trades; limit-order fill price bounded by limit; buying-power check includes slippage and commission; validation prices only after cheap refusals. 60 tests, same count, pass.
- Negotiation / goodwill: model gets redacted free text only; name, address, account digits composed around the body; empty completion throws.
- Test integrity: stripe-webhook-handlers 38 -> 54 cases, subscription-service 11 -> 22, credit-service 29 -> 30, PaperTradingEngine 60 -> 60, negotiation-service 34 -> 29 (removed cases cover the deleted goodwill-with-userInfo path). No skipped/loosened tests found in the files sampled.
- Mobile: all changed store/service/screen tests pass; mobile tsc 0 errors. authStore `updateProfile` diff logic (only changed fields sent, post-await identity check) traced and correct. CreateDisputeForm: letter is discarded when its source fields change (letterSource), bureau change drops incompatible picked item, error alert re-announces.

## Not covered

Did not read: src/app/page.tsx, pricing/page.tsx, ai-strategies, dashboard/analytics rewrites (marketing/layout churn), mobile paper-trading and OrderEntrySheet bodies, GoodwillLetterGenerator.tsx and DisputeGenerator.tsx bodies beyond their tests passing, SQL migrations (apply_subscription_sync, reset_monthly_allowance), `npm run lint`, coverage gate (`test:coverage:changed`).
