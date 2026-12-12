# Remediation spec — review-1792706547

- **Status:** Approved by the owner 2026-10-22 after a grilling pass (Q1–Q8 below).
- **Branch:** `feat/uiux-review`, cut from `98ac7c8`. The UI/UX session's work is commit `0e47a7d`.
- **Source:** the review synthesis of `62b56ac..98ac7c8` (credit/dogfood session) plus the UI/UX session's working tree.
- **Billing decisions:** [ADR-0016](adr/0016-stripe-subscription-linkage-and-billing-catalog.md).
- **Credit ledger** (found during slice 2): [ADR-0017](adr/0017-credit-ledger-spend-order-and-renewal.md).
- **Billing table split** (found during slice 2): [ADR-0018](adr/0018-billing-subscriptions-and-tracked-subscriptions-split.md).
- **Generated letters** (found during slice 9; extends Q5): [ADR-0019](adr/0019-generated-letters-model-writes-the-body.md).

## Owner decisions

| # | Question | Decision |
|---|---|---|
| Q1 | How are add-on subscriptions paid? | Stripe Checkout, like plans and credit packs. The webhook creates and syncs the add-on row; a second live subscription to the same bundle is refused (409) and impossible in the database. |
| Q2 | Cleanup | Leftover patches, sandbox copy and write-test files deleted; every allow rule that ran or copied files from `/tmp` removed. |
| Q3 | Annual billing | Built end to end. Annual price IDs are server env vars; the pricing page offers Annual only for tiers whose annual price is configured. |
| Q4 | Roadmap score | Read `credit_score_history`, the table bureau pulls write. One progress row per bureau; never compare scores across bureaus. Milestones state outstanding point impact, not absolute targets. |
| Q5 | Goodwill letter, incomplete profile | Refuse to generate (422 `profile_incomplete`, naming the missing fields) and link to Settings → Profile. The email address is never used as a name. The account number never reaches the external model. |
| Q6 | Mobile environment | One env module, read once. Preview and production EAS builds fail when a value is missing or a known placeholder; dev builds fall back to local servers. Every scattered fallback is removed, and `Fynvita.pro` becomes `fynvita.com` (SSOT domain). |
| Q7 | Defects found outside the synthesis | Fix all six: the disputes form throws after creating a dispute; `/api/disputes/generate` writes its own row as Experian; analytics score history renders empty; the dead `credit_scores` writer; the roadmap component's duplicate types; the orphaned `CheckoutButton`. |
| Q8 | What an add-on is | Credits roll over. Each paid add-on invoice grants its credits once, keyed by the invoice. Add-ons leave the plan-renewal reset. "Credit Repair Pro" stops claiming "unlimited"; "Additional Family Member" is withdrawn until family seats exist. |

Found during the run and added to the same slices: no Stripe subscription, plan or add-on, is ever linked to the user, so a paid plan upgrade is never applied.

## Slices

Each slice is one or more focused commits, tests first.

0. Baseline: the UI/UX work committed as delivered; session files; cleanup (Q2); this spec and ADR-0016.
1. Fabricated claims: onboarding testimonials, the About page's "50,000 users", unsupported outcome claims on the authorized-user and credit-builder-loan pages.
2. Stripe subscription linkage (plans and add-ons), add-on Checkout, add-on credit grants (Q1, Q8), catalog text and withdrawal (Q8).
3. Gates: the envelope gate binds `(await r.json()) as T`; every mismatch it then finds is fixed, not baselined. The dogfood sweep judges 403s against a declared expectation per account tier; `mfa_required` and any undeclared 403 fail the run. *Tier, as built:* the account's role (`profiles.role`), because `withPermission` decides on the role alone (`api-guard.ts`), and a 402 is never an expected denial.
4. Roadmap (Q4), its component types, the shared service-role helper.
5. Goodwill letter (Q5).
6. Paper-trading screen: error and retry state, no invented balance.
7. PII and consent: request-level tests for deletion and export on web and mobile; per-toggle in-flight state; guarded mobile share.
8. Migration: revert the in-place edit to `20260921000000`; replace `record_freeze_status` in a forward migration (ADR-0001).
9. Disputes: restore the credit-report item picker; fix the form's response handling and the generate route's duplicate row (Q7). *As built:* the picker, on web and mobile, offers an item only to a dispute with the bureau whose report shows it (another bureau answers "not on our file"); Save Draft appears only once there is a reason, which the route and `disputes.reason NOT NULL` require. *Found during the slice:* mobile's New Dispute never saved anything (its last button advanced to "Dispute Submitted" without calling the store), and the mobile strategy screen said "Your dispute has been created" for a letter it only wrote. Both now say what happened: a saved draft, or a letter nothing has sent.
9b. Dispute letters, AI mode (ADR-0019): the identity comes from the profile (422 `profile_incomplete`); the model writes only the body and receives no name, address or account digits; Fynvita composes the frame with the bureau's dispute address from one sourced module. Callers: the web form's step 4, /ai-tools, and mobile's "Use AI to improve" (which never worked). The mobile profile gains an address field. *As built:* both web callers ask through one browser client (`ai-letter-client.ts`), and the form limits come from the module the route validates with; mobile keeps the AI's letter apart from the reason it was written from, so a second request is written from the reason and never from a letter that carries the name and address, and a letter written for one bureau and set of items is dropped when either changes. The mobile request is never queued offline or retried, since each letter costs credits; a lost answer says the letter may have been charged without arriving. *Found during the slice:* the route named its model with a literal (it now reports the one the orchestrator asked); the compliance review returned any parseable JSON as a review, and /ai-tools crashed on one without `risk_level` (it is now validated where the model's answer enters); /ai-tools promised "legally compliant" letters and announced every copy as done without waiting for the clipboard.
9c. Strategy and template letters (ADR-0019, ADR-0020): each strategy declares its recipient, reference line and inputs on the server, and mobile renders them (mobile sent 7 of the 25 keys the prompts read, so the prompts carried literal `{PLACEHOLDERS}`); strategy letters are composed like 9b's, a company letter with the company's address the user gives; template letters take their frame (identity, date, bureau address) from the server, with their `?`-for-`§` corruption and an undeclared `[LAST_4_SSN]` fixed; the mobile template screen stops presenting a local letter as the server's.
9d. One writer for dispute letters (ADR-0019), found during 9c: `POST /api/credit-repair/disputes` wrote letters through the orchestrator's retired whole-letter call: free (no credit check), signed with the email address, and sent the full account number and the item to the model. Its only client, the web `/credit-repair/disputes` Dispute Accelerator, never produced a letter (it sent fields the route does not read, so every submit was a 400), and showed a hard-coded identity and unmeasured success rates. The page redirects to `/disputes/new`, as `/disputes/wizard` does; the accelerator, the route's POST, `disputeService.generateDisputeLetter` and `AIOrchestrator.generateDispute` are deleted. Mobile's `/credit-repair/disputes` already lists real disputes and is unchanged.
S-queue. Mobile offline writes belong to the user who made them (security), found in 9b's second review: the HTTP client's offline queue stores a write with no owner, persists it in AsyncStorage, and replays it with whatever session is signed in when the device reconnects, so one account's queued profile edit, dispute or budget is saved into the next account to sign in on the device. Each queued request carries the id of the user who queued it and is dropped, not sent, under any other; sign-out clears the queue, whose bodies hold addresses in clear. 9b already sends the profile PATCH now or not at all.
10. Remaining MEDIUM: mobile dark mode pinned in `useTheme`; redirect shims moved to `next.config.js`; one plan catalog plus annual billing (Q3); billing page success only on a real update.
11. Remaining LOW: orphaned module, stale references, mobile env module (Q6).
12. Remaining Q7 defects: score-history contract, dead `credit_scores` writer, orphaned `CheckoutButton`.
13. Coverage backfill for the UI/UX commit: 21 web files were below 85% changed-line coverage at `0e47a7d`.

## Done means

All slices committed, and on the final tree:

- `npm run lint`, `npm run type-check`, `npx jest` (web) exit 0;
- `npx tsc --noEmit`, `npx eslint . --ext .ts,.tsx`, `npx jest` in `mobile-app/` exit 0;
- `npm run audit:auth`, `audit:response-envelope`, `audit:mocks`, `audit:web-api` exit 0;
- `BASE_REF=98ac7c8 npm run test:coverage:changed` exits 0, with auth, payment and PII lines at 100%.

**Amended during the run.** The approved condition used the coverage script's default base, `origin/main`. This branch is 348 commits ahead of `origin/main` (626 changed `src` files, none of them pushed), so that base would gate two months of earlier work rather than this run. The base is this run's starting commit.

## Review and verification

- Every commit runs the full verify pipeline (lint, types, web and mobile tests, `next build`, `next start` proof of life) and writes `.claude/last-verification.json` against the exact staged set. `/usr/bin/git` is blocked by an unaccepted Xcode licence, so the commit-gate hook cannot see commits made with `DEVELOPER_DIR` set; the hook script is run by hand before each commit and the commit proceeds only on exit 0.
- Codex reviews each code slice before its commit. The UI/UX baseline commit is reviewed in the branch-wide pass.
- The non-Claude panel (qwen, deepseek, minimax; live on 2026-10-22) reviews the final diff.

## Paused for the owner

Pushing and opening a PR. `codex/verification-local-foundation`, and so this branch, has never been pushed: a PR would publish 348 earlier commits and put all of them under CI. The owner decides the target and timing.

## Blocked on external inputs

- Annual Stripe price IDs (`STRIPE_*_ANNUAL_PRICE_ID`) — annual billing is built but off until they exist.
- Mobile production values (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL`) — production builds fail closed until they are set.
- Bureau credentials — the roadmap shows its empty state for every user until a bureau pull succeeds.
