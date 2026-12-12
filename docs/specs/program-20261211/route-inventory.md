# Route inventory and dogfood coverage gaps — 2026-12-11

Scope: read-only inventory of every web page, API handler and mobile screen; what the existing
dogfood and verification tooling actually measures; where real-backend coverage is missing; and a
proposed protocol for the full dogfood pass. No server, simulator or sweep was started for this
document. Every count below comes from a command run on 2026-12-11 against branch
`feat/uiux-review` (working tree as found, including another session's uncommitted changes).

---

## 1. Inventory

### 1.1 Headline counts

| Surface | Count | Command |
|---|---|---|
| Web page routes | **203** (196 static, 7 dynamic) | `find src/app -name 'page.tsx' \| wc -l` -> `203`; dynamic: `find src/app -name page.tsx \| grep '\['` -> 7 |
| API route files | **362** in **48** top-level domains | `find src/app/api -name 'route.ts' \| wc -l` -> `362` |
| API verb handlers | **578**: GET 295, POST 178, DELETE 48, PATCH 38, PUT 19 (**283 mutating**) | Python scan of `export (async) function\|const <VERB>` plus `export { ... }` re-exports in every `route.ts`; 0 files exported no verb |
| Mobile route files | **233** screens + 32 `_layout.tsx` (265 files) | `find mobile-app/app -type f \( -name '*.tsx' -o -name '*.ts' \) \| wc -l` -> `265`; `-name '_layout.tsx'` -> `32` |
| Mobile dynamic screens | **8** | `find mobile-app/app -name '*.tsx' \| grep '\['` |
| Mobile route groups | 2 (`(auth)`, `(tabs)`) | `find mobile-app/app -type d -name '(*)'` |

Drift against earlier documents, stated so nobody quotes a stale figure:
- Web pages: 203 now vs 204 in the 2026-09-15 sweep. The one route gone is `/credit-repair/disputes`
  (diff of `docs/specs/evidence/dogfood-web-20260915.json` route patterns against the current tree).
  None were added.
- API: 362 files / 578 handlers now vs 359 / 578 in `docs/specs/verification-program.md:65-66`.
  Per-verb split moved (GET 291 -> 295, POST 182 -> 178, DELETE 49 -> 48, PUT 18 -> 19).
- Mobile: 233 screens now vs "231 routes" (`dogfood-report.md` Round 3) and "252 routes"
  (`scripts/mobile-render-sweep.mjs:8`). `CLAUDE.md` says 257. None of these are the same unit;
  233 is screen files excluding layouts.
- `CLAUDE.md` §3 (284 API routes, 199 pages, 30 migrations) is stale; migrations are now 123
  (`ls supabase/migrations | wc -l`).

### 1.2 Web page routes by domain (first URL segment, route groups stripped)

Command: `find src/app -name page.tsx | sed 's#src/app##; s#/page.tsx##; s#/([^/]*)##g' | awk -F/ '{print ($2==""?"/":$2)}' | sort | uniq -c | sort -rn`

| Domain | Pages | Domain | Pages | Domain | Pages |
|---|---:|---|---:|---|---:|
| financial | 26 | auth | 4 | invest, journey, leaderboard, loans, login | 1 each |
| credit-builder | 18 | help | 4 | notifications, persona-features, pricing | 1 each |
| marketplace | 15 | recommendations | 4 | privacy-policy, profile, rewards | 1 each |
| dashboard | 14 | tax | 4 | student-loan-agent, student-loans | 1 each |
| investments | 13 | billing | 3 | subscriptions, terms, `/` | 1 each |
| admin | 12 | insights | 3 | about, ai-strategies, ai-tools, badges | 1 each |
| settings | 8 | documents | 2 | challenges, chat, credit-monitoring | 1 each |
| credit-repair | 7 | financial-intelligence | 2 | credit-reports, demo, experts | 1 each |
| analytics, budgeting, credit, disputes, onboarding | 5 each | identity, payment | 2 each | features, financial-hub, goals | 1 each |

Dynamic web pages (7): `/disputes/[id]`, `/documents/[id]`, `/admin/users/[id]`,
`/trading/strategies/[id]`, `/financial/coach/goal-detail/[id]`, `/investments/analyze/[symbol]`,
`/investments/crypto/[coinId]`.

### 1.3 API handlers by domain

| Domain | Files | Handlers | Domain | Files | Handlers |
|---|---:|---|---|---:|---|
| financial | 94 | GET 75, POST 37, PATCH 12, DELETE 10, PUT 1 | credit-monitoring | 5 | GET 5, POST 1, PUT 1, PATCH 1 |
| investments | 34 | GET 33, POST 11, PATCH 3, DELETE 2 | documents | 5 | GET 5, POST 2, PATCH 1, DELETE 3 |
| trading | 27 | GET 21, POST 18, PUT 2, DELETE 4 | cron | 5 | GET 5 |
| ai | 23 | GET 17, POST 19, PUT 1, PATCH 1, DELETE 1 | analytics | 5 | GET 5, POST 2 |
| tax | 17 | GET 8, POST 9, PATCH 1, DELETE 3 | chat | 4 | GET 3, POST 3, PATCH 1, DELETE 1 |
| credit-repair | 15 | GET 15, POST 5, PUT 4, DELETE 5 | payment | 4 | GET 1, POST 3 |
| admin | 14 | GET 13, POST 3, PATCH 2 | student-loans | 4 | GET 4, POST 2, PATCH 1, DELETE 1 |
| marketplace | 12 | GET 10, POST 12, PUT 8, PATCH 8, DELETE 8 | monitoring | 4 | GET 3, POST 2, DELETE 1 |
| disputes | 12 | GET 10, POST 4, PATCH 3, DELETE 2 | privacy, addons, federal, credits | 3 each | see script |
| credit-builder | 11 | GET 11, PUT 1 | credit, servicers, ml, affiliate, automation, onboarding | 2 each | see script |
| auth | 8 | GET 3, POST 6, PATCH 1, DELETE 2 | 16 single-file domains | 1 each | settings, goals, activity, strategies, health, user, csrf, test-db, profile, voice, experts, federal-programs, credit-report, performance, email, ws |
| gamification | 8 | GET 6, POST 6 | | | |
| notifications | 6 | GET 5, POST 4, PUT 1, PATCH 1, DELETE 3 | | | |
| credit-bureau | 5 | GET 3, POST 4 | | | |

Workflow-relevant API routes (from `find src/app/api -name route.ts | grep -iE 'plaid|stripe|payment|privacy|onboard|webauthn|backup|paper|dispute'`):
- Plaid: `/api/financial/plaid/{link-token,exchange-token,hosted-link,webhooks,enrich,income,investments,liabilities}`
- Billing: `/api/payment/{checkout,webhook,billing,billing/plan}`, `/api/addons/subscribe`, `/api/credits/*`
- GDPR: `/api/privacy/{export,delete,consent}`, `/api/financial/export`
- MFA: `/api/auth/webauthn/{register,register/verify,authenticate,authenticate/verify,credentials}`, `/api/auth/backup-codes{,/redeem}`, `/api/auth/sessions`
- Disputes: `/api/disputes{,/[id],/[id]/send,/generate,/generate-student-loan,/templates,/strategies,...}`, `/api/credit-bureau/dispute`, `/api/cron/{dispute-followups,check-dispute-status}`
- Paper trading: `/api/trading/paper{,/orders,/positions,/positions/close,/performance,/reset}`
- Onboarding: `/api/onboarding/{progress,complete}`
- Note: `/api/test-db` still exists; it is admin-gated (`src/app/api/test-db/route.ts:18-19`) and its own
  comment says it "should be removed before launch" (`:9-10`). P2.

### 1.4 Mobile screens by domain

Command: `find mobile-app/app -type f -name '*.tsx' ! -name '_layout.tsx' | sed 's#^app/##; s#\.tsx$##; s#([^/]*)/##g' | awk -F/ '{print (NF==1?"(root)":$1)}' | sort | uniq -c | sort -rn` (run from `mobile-app/`)

| Domain | Screens | Domain | Screens | Domain | Screens |
|---|---:|---|---:|---|---:|
| financial | 19 | (root): `index`, `handoff`, `(tabs)` x10, `(auth)` x3 | 15 | coach, tax | 6 each |
| credit-builder | 18 | trading | 14 | onboarding, student-loans, monitoring, insights, help, credit, budgeting, analytics | 5 each |
| investments | 17 | marketplace, dashboard, admin | 12 each | rewards, reports, recommendations | 4 each |
| financial-intelligence | 10 | settings | 9 | billing | 3 |
| dispute | 8 | credit-repair | 8 | loans, identity, documents | 2 each |
| | | | | search, profile, notifications, document, chat, activity | 1 each |

Dynamic mobile screens (8): `reports/[id]`, `investments/analyze/[symbol]`, `dispute/[id]`,
`student-loans/[id]`, `documents/[id]`, `document/[id]`, `monitoring/alerts/[id]`,
`trading/strategies/[id]`. Known path collisions (SF-30): `(tabs)/credit.tsx` vs `credit/index.tsx`
and five others (`docs/specs/security-findings.md:1306`); a sweep confirmation on those paths cannot
tell which file rendered.

### 1.5 Onboarding flow, end to end

**Web**

| # | Screen / call | File | Next step (evidence) |
|---|---|---|---|
| 1 | `/pricing` (optional; `?plan=` remembered) | `src/app/pricing/page.tsx` | signup |
| 2 | `/auth/signup` -> `SignUpForm` -> `supabase.auth.signUp` (no `emailRedirectTo`) | `src/app/auth/signup/page.tsx`, `src/components/auth/SignUpForm.tsx:57-68`, `src/hooks/useAuth.ts:98-106` | on success `router.push("/onboarding")` (`SignUpForm.tsx:68`) |
| 2b | OAuth (Google/GitHub) -> `/auth/callback?next=/onboarding` | `SignUpForm.tsx:80`, `src/app/auth/callback/page.tsx:52,90` | `/onboarding` |
| 3 | Email verification | none in the web flow | Local Supabase has `enable_confirmations = false` (`supabase/config.toml:226`). The password signup navigates to `/onboarding` immediately; with confirmations ON (hosted setting unverified) `signUp` returns a user without a session, and the flow has no "check your email" step. **Gap, P1, unverified on hosted.** |
| 4 | `/onboarding` (intro) | `src/app/onboarding/page.tsx:200` | link to `/onboarding/profile` |
| 5 | `/onboarding/profile` | `src/app/onboarding/profile/page.tsx:108` | `/onboarding/goals`; progress via `POST /api/onboarding/progress` (`src/hooks/useOnboardingProgress.ts:72`) |
| 6 | `/onboarding/goals` | `src/app/onboarding/goals/page.tsx:200` | `/onboarding/connect` |
| 7 | `/onboarding/connect`: real Plaid Link (`connectBankWithPlaid` -> `/api/financial/plaid/link-token` -> Link -> `/api/financial/plaid/exchange-token`) and bureau pull (`POST /api/credit-repair/reports`) | `src/app/onboarding/connect/page.tsx:17-19,160,218,232`, `src/lib/plaid/open-plaid-link.ts:89,137` | `/onboarding/complete` |
| 8 | `/onboarding/complete` | `src/app/onboarding/complete/page.tsx:418,465` | `/dashboard`, or `/billing/subscription?plan=<intended>` |
| 9 | `/dashboard` | `src/app/dashboard/page.tsx` | first dashboard |

Observed defect candidate: **web never marks onboarding complete.** The only callers of
`POST /api/onboarding/complete` are mobile (`mobile-app/src/services/api/user.ts:233`,
`mobile-app/src/store/authStore.ts:517`); `grep -rn "api/onboarding/complete" src` finds only the
route itself and the generated OpenAPI spec. Web also has no redirect that sends an un-onboarded user
to `/onboarding` on login (`LoginForm.tsx:21` goes to `safeRedirectPath(?redirect)`). A user who
onboards on web will be sent through onboarding again on mobile (`mobile-app/app/index.tsx:47-48`).
P2, needs confirming on a live run.

**Mobile**

| # | Screen | File | Next step (evidence) |
|---|---|---|---|
| 1 | `/` launch gate | `mobile-app/app/index.tsx:35-51` | no user -> `/onboarding`; user but `!onboardingCompleted` -> `/onboarding/profile`; else `/(tabs)` |
| 2 | `/onboarding` intro carousel (signed out) | `mobile-app/app/onboarding/index.tsx:96,286` | Skip/Sign In -> `/(auth)/login` |
| 3 | `/(auth)/register` | `mobile-app/app/(auth)/register.tsx:56` | `router.replace("/")` -> launch gate |
| 3b | `/(auth)/login`, `/(auth)/forgot-password` | `(auth)/login.tsx:38,47,256,299` | `/` |
| 4 | Email verification | none in the app | same gap as web |
| 5 | `/onboarding/profile` | `onboarding/profile.tsx:79,83` | `/onboarding/goals` |
| 6 | `/onboarding/goals` | `onboarding/goals.tsx:122,126` | `/onboarding/connect` |
| 7 | `/onboarding/connect`: `PlaidHostedLink` (hosted-link -> WebView -> deep-link callback), bureaus via `creditMonitoringApi` | `onboarding/connect.tsx:14,17,86,95,351-365` | `/onboarding/complete` (Skip allowed) |
| 8 | `/onboarding/complete` -> `POST /api/onboarding/complete` | `onboarding/complete.tsx:92,96`, `src/store/authStore.ts:517` | `/(tabs)` (Home) or a chosen route |

---

## 2. Existing dogfood and verification tooling

| Tool | Route subset | Signed in? | Viewports | Screenshots | axe | Interactions | Real backend? | Last recorded result |
|---|---|---|---|---|---|---|---|---|
| `scripts/dogfood-sweep.mjs` (1,482 lines) | All web pages from the filesystem (`collectRoutes`, `:97-110`); 7 dynamic via `scripts/dogfood-seeds.json`; `--skip/--limit/--match/--retry-from` | Yes, real form login as `dogios@fynvita.test`, waits for `button[type=submit]:not([disabled])` (`:1289-1310`); preflights seed ownership and role | Render at 1440x900 (`:1250`); overflow at 390, 768, 1440 (`:427-429`), re-confirmed with a fresh load. **1280 never** | **None** (`grep -c screenshot` -> 0) | **None** (only "axe" hit is an unrelated string, `:808`) | **Render only.** Collects HTTP status, redirect-to-login, error boundary, console errors, failed requests (4xx/5xx, aborted), content settle, arrival. No clicks, forms or keyboard | Yes: verification runtime on `127.0.0.1:3100` + local Supabase `54421` (memory: runtime guards). Successful API calls are **not recorded** (result keys: `route,status,landedOn,bodyChars,...,failedRequests,problems,ok,arrived`) | Full: `docs/specs/evidence/dogfood-web-20260915.json`: 204 tested, 0 unmeasured, 192 arrived, 20 not-ok (11 admin no-arrive as non-admin, `/financial/coach` + `/financial/spending` crashes since fixed, freeze/identity-theft 404s, VAPID 503, budgets ERR_ABORTED x2, `/documents/[id]` CSP, `/admin/users/[id]`). Latest artifact: root `dogfood-report.json` (gitignored, 2026-09-15 23:25), one 34-route shard: 5 not-ok incl. overflow at 390px on `/documents/[id]` (+104px) and `/trading/strategies/[id]` (+82px). **No sweep recorded since 2026-09-15.** |
| `scripts/dogfood-sweep-sharded.sh` | Drives the above in shards (default 34), fresh `verification-runtime.mjs web` per shard | as above | as above | none | none | none | yes | No recorded run in repo. Header references `scripts/dogfood-merge-shards.mjs`, which **does not exist** (`ls` -> No such file). Shards default to `/tmp/dogfood-shards` (wiped when idle: memory note `fynvita-tmp-run-state-wiped`). |
| `scripts/dogfood.sh` | One API route per invocation | Yes, two real users minted via GoTrue admin | n/a | n/a | n/a | GET only: authed 200, unauth reject, cross-user read (`:168,191,201`) | Yes, but hardcodes `127.0.0.1:54321/54322` (`:39-40`) and default port 3000 (`:30`), neither of which is the verification stack (54421, 3100); :3000 is an unrelated LibreChat container (memory: audit traps 6b) | Not in `package.json`; no recorded batch run. |
| `scripts/mobile-render-sweep.mjs` (`npm run dogfood:mobile`) | Every `.html` in an Expo **web** export (`collectHtml`, default `/tmp/fynvita-verify/expo-web`) | **No.** Static server on :4319, no login, no API (`:200-217`) | 390x844 only (`:213`) | none | none | render only: page errors, console errors, BLANK/RENDERED word floor, indicative overflow | **No** (React Native Web, no backend) | Added 2026-09-16 (`42c90e4`); **no result recorded** anywhere in `docs/`. |
| `mobile-app/scripts/dogfood-mobile.mjs` (871 lines) | Every expo-router route by deep link `exp://<host>:8081/--/<route>` on an iOS simulator; 8 dynamic via `mobile-app/scripts/dogfood-seeds.json` (5 seeded, 3 unseeded by design) | Yes, real account in Expo Go; native JWT identity observed via `verification-mobile-proxy.mjs` | Device size only (iPhone 17 Pro) | none in the harness (grep: 0) | accessibility tree read via `idb ui describe-all`, not an axe audit | Render only: ErrorBoundary, Unmatched Route, element floor | Partly. Expo Go is a **dev** build; `creditStore`/`disputeStore`/`investmentStore` historically returned seed data under `__DEV__` (G-031), so data shown is not proof of the API path | `dogfood-report.md` Round 4 (2026-08): 223 static 0 FAIL, 8/8 dynamic 0 FAIL. `verification-program.md:41-44` records 231 of 232 measured, 180 arrived. Not re-run since. |
| `scripts/verification-sweep-contract.mjs` | Shared contract: `validateSeedDocument`, `expandDynamic` (unseeded patterns reported, never dropped), `summarizeSweep`, `parseAccessibilityScreen`, `selectRoutes` | n/a | n/a | n/a | n/a | n/a | n/a | Mutation evidence `docs/specs/evidence/sweep-contract-mutations.json` (2026-09-05). |
| `scripts/verify-seed.mjs` (`npm run verify:seed`) | Fixture rows in `scripts/verification-fixtures.json`: 2 users (`owner`, `other`), 7 records across credit (3 tables), disputes, documents, goals, strategies | password grant per user + anon | n/a | n/a | n/a | SELECT isolation: owner reads 1, other and anon denied | Yes | Writes `docs/specs/evidence/local-seed-verification.json`. Scope stated in the script: "Fixture ownership and SELECT isolation only; not a complete RLS or domain audit". **No admin fixture.** |
| `scripts/dogfood-seeds.json` | Ids for the 7 web dynamic routes, owner `dogios@fynvita.test`; `/admin/users/[id]` points at `m@t.co` deliberately | | | | | | | |
| Workflow browser scripts (`docs/specs/evidence/verification-{budget,income,notifications,login-visibility}-browser.*`) | Budgeting, income, notifications, login | Yes, real local accounts | income includes a 390px check | yes (png) | no | **Yes: real create/edit/delete, reload persistence, cross-account isolation, invalid input** | Yes | All passed on 2026-09-08 (`verification-program.md:479-487`). The only real-backend workflow coverage in the repo. |
| Playwright `e2e/` (16 specs) | Selected pages | **Fake**: `NEXT_PUBLIC_E2E_AUTH_BYPASS` (`playwright.config.ts:47`, `src/hooks/useAuth.ts:48`, `src/components/chat/ChatInterface.tsx:44`) | default | Playwright default | `e2e/investments/accessibility.spec.ts` is the only `@axe-core/playwright` user | some | No (middleware/RLS never see a JWT) | Not recorded for this program. |
| Cypress `cypress/e2e/` (21 specs) | API + pages | No (`authToken = "mock-jwt-token"`, `verification-program.md:94`) | default | no | no | some | Accept 401/500 as pass (`verification-program.md:94-98`) | Not recorded. |
| Detox `mobile-app/e2e/` (4 specs: auth, onboarding, creditScore, disputes) | Journeys | Yes | device | no | no | yes | Yes | Never run in CI (`verification-program.md:104-105`); no recorded result. |
| `docs/launch/browser-review-gate.md` | Release criterion for any changed page | n/a | 390, 768, 1280, 1440 | required as PR evidence | axe 0 serious/critical | keyboard-only pass, reduced motion, contrast | n/a | A checklist; no script implements it. |

Last full-program verdict on file: `.claude/last-verification.json` -> `verdict: PASS`, `build: PASS`,
`proof_of_life: live=200 home=200`, run `review-1792706547 remediation`. That is a unit/build gate,
not a dogfood sweep.

---

## 3. Coverage gaps (no real-backend dogfood coverage)

"Covered" means a signed-in run against the local Supabase stack with a durable artifact. By that bar:

### 3.1 Web pages (203)

| Gap | Routes | Severity |
|---|---|---|
| Never captured as an image at any viewport; no axe; no keyboard pass; no 1280 viewport; no primary interaction | **all 203** | P1 (the browser-review gate cannot be claimed for any page) |
| Rendered signed in, but last measured 2026-09-15 on a tree that has had ~3 months of commits since | all 203 | P1 (stale) |
| Overflow at 390/768/1440 with a durable artifact | only 34 routes (root `dogfood-report.json`, gitignored); the other ~170 have no artifact | P2 |
| Never rendered as an admin: redirect to `/dashboard?error=unauthorized` because no admin fixture exists | 12 admin pages (`/admin`, `/admin/{analytics,audit,config,disputes,features,health,logs,settings,subscriptions,users,users/[id]}`) | P1 |
| Rendered only an empty state because the domain is unseeded (seed covers credit, disputes, documents, goals, strategies) | budgets, bills, debt, income, savings, spending, transactions, trading orders/positions, notifications, commerce/marketplace, tax, investments holdings, student loans, gamification (`verification-program.md:167-170`, `verification-fixtures.json`) | P1 |
| Known open failures at the last run | `/credit-builder/freeze`, `/credit-builder/identity-theft` (404 APIs), `/settings/notifications` (VAPID 503, operator-owned), `/documents/[id]` (CSP blocks S3 frame), `/credit-builder/budget`, `/financial/budget` (ERR_ABORTED, dev-only suspected) | P2 |
| Public, signed-out pages never swept signed out (the sweep always logs in) | `/`, `/pricing`, `/about`, `/features`, `/terms`, `/privacy-policy`, `/auth/*`, `/login`, `/demo`, `/help/*` | P2 (gate requires zero console errors on public pages) |

### 3.2 API handlers (578 on 362 files)

| Gap | Count | Severity |
|---|---|---|
| No black-box request at all: M1a (all GET + unauth probe on all verbs) and M1b (mutating) from `verification-program.md:248-270` have no artifact | 578 | P0 for the 283 mutating handlers on money/auth/PII paths, P1 otherwise |
| GETs reached only incidentally by a page load; the sweep records failures, not successes, so which handlers were exercised cannot be computed from any artifact | unknown | P1 (instrument gap) |
| Mutating handlers exercised for real | only budgets, income, notifications (2026-09-08) | |
| Cross-user probes on mutating verbs | 0 | P0 (IDOR class, FND-030/041-044 history) |
| Webhook replay (`/api/payment/webhook`, `/api/financial/plaid/webhooks`, `/api/affiliate/webhooks`) | 0 real deliveries | P0 |
| Cron handlers (`/api/cron/*`, 5) | 0 | P2 |

### 3.3 Mobile screens (233)

| Gap | Count | Severity |
|---|---|---|
| No screenshot from any harness | 233 | P1 |
| Last simulator sweep 2026-08 (Round 4); since then mobile files changed (git status shows `mobile-app/app/dispute/*`, `trading/*`, `settings/*`, `_layout.tsx`, `index.tsx` modified in the working tree) | 233 | P1 |
| Data shown in a dev build may not come from the API (G-031) | stores using `__DEV__` branches: `creditStore.ts:154,205,267` and others | P1 |
| Mobile points at hosted Supabase by default (`dogfood-report.md` "Not verified"); three conflicting `EXPO_PUBLIC_API_URL` values (memory: audit traps 6) | all | P0 for any run (writes to the hosted project) |
| Unseeded dynamic screens | `reports/[id]`, `student-loans/[id]`, `monitoring/alerts/[id]` | P2 |
| Arrival unconfirmed (no declared title) | ~51 of 231 at last count (`verification-program.md:57-61`) | P2 |
| Android | 0 (harness is iOS only) | P3 for this program |

### 3.4 Multi-step workflows

| Workflow | Web real-backend | Mobile real-backend | Notes | Severity |
|---|---|---|---|---|
| Signup -> verify -> onboarding -> dashboard | **none** | Detox `onboarding.e2e.ts`, never run in CI, no result | No email-verification step exists (§1.5); web never calls `/api/onboarding/complete` | P1 |
| Plaid Link (sandbox) -> exchange -> accounts/transactions | **none** | **none** | Code defaults `PLAID_ENV` to `sandbox` (`src/lib/financial/plaid-client.ts:11`); Link runs in a Plaid iframe (web) and a WebView + deep link (mobile) | P1 |
| Dispute create -> letter -> "send" | **none** (`/disputes/[id]` rendered only) | Detox `disputes.e2e.ts`, no result | `PATCH /api/disputes/[id]/send` only marks the dispute sent (`route.ts:1-4,12`); there is no mail provider, so "mail" cannot be dogfooded and must not be claimed | P1 |
| Paper trade (order -> position -> close -> performance) | **none** | **none** | Memory: `paper_orders.time_in_force` NOT NULL broke a mocked-green caller on first live request | P1 |
| Subscription checkout (Stripe test mode) -> webhook -> tier | **none** | **none** | `grep -rni stripe cypress/e2e e2e` -> zero (`verification-program.md:111`) | P0 (money) |
| GDPR export / erase | **none** | **none** | B2 erasure resilience fix was unit-tested over mocks; erase is destructive, so it needs a throwaway user | P0 (legal) |
| MFA: passkey register/authenticate, backup codes, session revoke | **none** | **none** | UI exists: `src/app/settings/security/page.tsx` uses `MFAManagementPanel`; `LoginForm` uses `MfaChallengeStep`. WebAuthn needs a Chromium virtual authenticator | P0 (auth) |
| Budgeting, income, notifications, login visibility | covered 2026-09-08 | not covered | only real workflows on file | |

### 3.5 Environment constraints folded in (from project memory)

1. `next dev` grows ~123 MB per route; one process dies near route 150 (5.4 GB by route 46 measured).
   Shard at 34 routes with a fresh server, or move to `next build && next start`. The sweep's own comment
   says ~95 MB/route (`dogfood-sweep.mjs:61`); the memory note and the sharded script say 123. Use 34.
2. Verification runtime (`npm run dev:verification`) snapshots source and exits on any repo change; it
   runs from a temp snapshot, not the working tree. Do not edit the repo during a sweep. Another
   session is editing this tree right now, so a sweep must run from a separate worktree or after that
   session ends.
3. Ports: app `3100`, Supabase API `54421`, DB `54422`, studio `54423`. `:3000` is LibreChat, `:3001`
   a stale Next, `:3002` healthy. Repo-root `.env.local` points at the hosted project.
4. All three Supabase values (URL, anon, service role) must be local; `NEXT_PUBLIC_*` is inlined at
   build time, so a production build must be built with local values and checked
   (`grep -c 127.0.0.1:54421 .next/...`).
5. Login: wait for `button[type="submit"]:not([disabled])`, assert the fill survived.
6. Seed ids must belong to the signed-in user (404 otherwise, which reads as a broken screen).
7. A batch of failures means suspect the instrument first (dev restarts, stale bundle, wrong user).
8. Evidence in `/tmp` is wiped when idle; durable output goes under `docs/specs/evidence/` or
   `.claude/memory/runs/<run>/`.
9. Metro + simulator + Next together exceed this machine; run web and mobile sweeps sequentially.
10. Expo Go keeps the old bundle; `simctl terminate` before re-testing. `idb ui tap` takes points
    (iPhone 17 Pro 402x874).

---

## 4. Proposed dogfood protocol

### 4.1 Environment (once per batch)

- Separate worktree at a pinned commit, so the provenance guard and other sessions cannot collide.
- Local Supabase via the verification stack (54421/54422), `supabase db reset` from migrations,
  then seed. Production build of the web app on :3100 built with local `NEXT_PUBLIC_*` values
  (removes the heap limit; the provenance-guard change this needs is its own task, flagged in
  `dogfood-fix-queue-20260915.md:218-222`). Until then, dev runtime with 34-route shards.
- Fixture identities: `owner` (free tier), `other` (cross-user), `admin` (new; role set server-side,
  never via `user_metadata`), `pro` (paid tier via a Stripe test-mode subscription), `fresh`
  (created per run for onboarding and erase).
- Seed expansion: budgets, bills, debts, income, savings, transactions (Plaid sandbox data via the
  real exchange, not hand-written rows), paper orders/positions, notifications, marketplace,
  tax, student loans, credit alerts and reports for the mobile owner. Every seeded table
  re-verified by an extended `verify-seed.mjs`.
- Artifacts written to `docs/specs/evidence/dogfood-20261211/` (gitignore check first; screenshots
  may be large, so store a manifest plus PNGs under `.claude/memory/runs/` if they should not be committed).

### 4.2 Per-route evidence (web)

For each route, per role that should see it:
1. Full-page screenshot at 390x844, 768x1024, 1280x800, 1440x900, each from a fresh navigation.
2. Console errors (deduped), page errors, and **every** network request with status (record successes
   too, so API coverage becomes computable).
3. Network 4xx/5xx and aborted requests, classified with the existing expected-denial logic.
4. axe-core via `@axe-core/playwright` (already a dependency) at 390 and 1440: serious/critical count.
5. Keyboard: Tab through the page, assert a visible focus indicator on each stop, no trap, skip link works.
6. One primary interaction declared per route in a route manifest (open a dialog, submit the main
   form with valid data, change a filter), with the resulting network call asserted. Routes with no
   declared interaction are reported UNDECLARED, not passed.
7. Overflow (existing detector), arrival (existing), reduced-motion render at 390.

### 4.3 Pass/fail

A route PASSES only if: arrived; HTTP < 400 or a declared expected denial; zero page errors; zero
console errors; zero unexpected 4xx/5xx; zero serious/critical axe; no overflow at any width; keyboard
pass; primary interaction produced its expected request and visible state change; four screenshots
present and non-blank. Anything not measured is UNMEASURED and fails the batch. A batch where more than
20% of routes fail is first re-run with the instrument checked (memory rule 7) before findings are filed.

### 4.4 Shards and batches (web)

34 routes per shard on a dev runtime; production build allows ~60 (hypothesis). Batches by domain:

| Batch | Routes | Shards | Est. effort (hypothesis) |
|---|---:|---:|---|
| Public + auth + onboarding (signed out, then `fresh`) | ~20 | 1 | 0.5 day incl. onboarding journey |
| Dashboard, settings, profile, billing, notifications | ~28 | 1 | 0.5 day |
| Financial + budgeting + financial-intelligence + goals | ~38 | 2 | 1 day |
| Credit, credit-builder, credit-repair, disputes, credit-reports, identity | ~38 | 2 | 1 day |
| Investments, trading, invest, tax | ~24 | 1 | 0.75 day |
| Marketplace, analytics, insights, recommendations, rewards, misc | ~43 | 2 | 0.75 day |
| Admin (as `admin`) | 12 | 1 | 0.5 day |

Machine time per 34-route shard with 4 screenshots + axe + keyboard + one interaction: ~15-25 minutes
(hypothesis; current render-only shards take ~4 minutes per the memory note). Human triage dominates.

### 4.5 Workflows (each a scripted journey with DB assertions, pattern of `verification-budget-browser.mjs`)

1. Onboarding web and mobile with a `fresh` user, through dashboard; assert `profiles.onboarding_completed`.
2. Plaid sandbox Link: web drives the Link iframe with Plaid's documented sandbox credentials
   (`user_good` / `pass_good`, per Plaid sandbox docs: https://plaid.com/docs/sandbox/test-credentials/);
   for headless runs, `/sandbox/public_token/create` skips the UI
   (https://plaid.com/docs/api/sandbox/#sandboxpublic_tokencreate) and then the real
   `/api/financial/plaid/exchange-token`; fire a sandbox webhook
   (`/sandbox/item/fire_webhook`) at `/api/financial/plaid/webhooks`. One UI run plus API runs.
   Needs PLAID_CLIENT_ID and a sandbox secret via Doppler (not configured yet, BRIEF.md).
3. Dispute create -> generate letter -> mark sent; assert row state and letter content; record that no
   mail provider exists.
4. Paper trade: place, fill, position, close, performance; reset.
5. Stripe test-mode checkout with test card via Stripe-hosted checkout, `stripe listen` forwarding to
   `/api/payment/webhook`, assert tier, replay the same event and assert one state change.
6. GDPR export (download parses, contains only the caller's rows) and erase on a `fresh` user (every
   user table empty for that id; the other user untouched).
7. MFA: Chromium virtual authenticator (CDP `WebAuthn.addVirtualAuthenticator`) for passkey register and
   login; backup code generate and redeem once (second redeem rejected); session revoke from a second context.
8. Cross-user probes for every mutating handler with an id, under the reset guarantee (M1b).

Effort: ~0.5 day per workflow script once seed and fixtures exist, 1 day for Stripe and MFA each
(hypothesis). About 5-6 days total.

### 4.6 Mobile on the iOS simulator

- Point mobile at local Supabase and the :3100 API with one `EXPO_PUBLIC_API_URL`; confirm by grepping the
  served bundle, not the env file.
- Expo Go is a dev build, so data checks need either the `__DEV__` seed branches proven removed or an
  `expo run:ios` Release build (blocked historically by code signing; Expo Go path chosen in Round 3).
  Prefer a Release simulator build (hypothesis: feasible with `--configuration Release` on a simulator
  destination; unverified).
- Extend `dogfood-mobile.mjs` with `xcrun simctl io <udid> screenshot` per route and a per-screen primary
  tap for a declared subset. Pass/fail mirrors web minus axe (use the accessibility tree for missing
  labels instead).
- Run after web, never concurrently. 233 screens at ~10 s each is ~40 minutes machine time per pass,
  plus relaunches after crashes; ~2 days including triage (hypothesis).
- `mobile-render-sweep.mjs` stays a cheap pre-check (RN Web, no backend); it is not dogfood evidence.

### 4.7 Tooling fixes needed before the run (all small)

1. Record all requests, not only failures, in `dogfood-sweep.mjs`.
2. Add screenshots, axe, 1280 viewport, keyboard and manifest-driven interaction to the sweep.
3. Write the missing `scripts/dogfood-merge-shards.mjs`, or drop the reference.
4. Point `scripts/dogfood.sh` at the verification ports or make them flags.
5. Add `admin` and `pro` fixtures and the seed expansion; extend `verify-seed.mjs`.
6. Add a signed-out pass for public routes.

Total estimate for one complete web + mobile + workflow pass, including the tooling above and triage
but excluding fixes: **~10-13 working days** (hypothesis).
