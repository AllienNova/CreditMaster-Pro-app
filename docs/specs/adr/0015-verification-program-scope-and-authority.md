# ADR-0015 — Verification program: scope, authority, and the launch bar

- **Status:** Accepted
- **Date:** 2026-08-31
- **Deciders:** operator (AlienNova), with the engineering analysis below
- **Supersedes:** the open decisions D1–D6 in `docs/specs/verification-program.md` §5
- **Method:** decided through a structured grilling session. Every factual claim
  below was executed or read, not assumed; three of the engineering
  recommendations were **overturned by evidence gathered during the session** and
  those reversals are recorded rather than quietly dropped.

---

## Context

`docs/specs/verification-program.md` established that 18,133 passing tests prove
almost nothing about whether a real user workflow works: 0 tests use
`supertest`, 0 call a real `localhost`, Cypress accepts 401 (and in three specs
500) as a pass, Playwright's session is client React state that never reaches
middleware or RLS, and the only genuine journeys are 4 Detox specs CI never
runs. The program to fix that needed scope and authority decided before it could
run unattended.

## Decisions

### D6 — Verification target: **local only**

Docker Postgres + local Supabase, seeded. Stripe CLI forwards webhooks to
localhost (`stripe listen --forward-to`), and Plaid sandbox fires them via
`/sandbox/item/fire_webhook`, so the "webhooks can't reach local" objection
raised in the program document was overstated and is withdrawn.

**Struck from consideration:** verifying against the existing "staging". It is
not a separate environment — `deploy-staging` and `deploy-production` share
`VERCEL_PROJECT_ID`, and exactly one Supabase project is referenced anywhere in
the repo. "Staging" is a preview URL wired to the production database. Firing
287 mutating verbs at it is an incident, not a test run.

### D-fix — The agent fixes autonomously, after establishing **why**

Not "make the symptom go away". A fix counts as investigated only with all six:

1. reproduce and capture the **actual** error (stack trace, SQL code, HTTP body)
2. name the root cause as a `file:line` or a schema fact
3. a test that fails **for that reason**, written before the fix
4. fix; test passes
5. mutation check — restore the bug, watch the test fail again
6. the commit records the error text, root cause, and mutation evidence

**Circuit breaker:** three attempts without a named root cause → file, don't fix.
This exists because "after an investigation" is exactly the instruction that
erodes at hour six of an unattended run.

**Standing prohibition, no exceptions:** never make a failing check pass by
widening what counts as success — no catch-and-return-empty, no accepting an
error state, no editing a gate's baseline file, no disabling a rate limiter.

### D-scope — Build **everything**. No shortcuts, no withdrawal

Where a gap could be closed either by building the feature or withdrawing the
claim, we build. The 20 services whose tables do not exist get built and
dogfooded, not deleted.

**Evidence that made this tractable — and it reversed the engineering
recommendation.** The initial advice was to triage against launch scope, on the
assumption that 20 features meant 20 greenfield builds. Research before building
showed otherwise. For gamification:

| layer | state |
|---|---|
| Web UI | 3+ screens (`/badges`, `/leaderboard`, `/rewards`, `/challenges`) |
| Mobile UI | 5 screens (`app/rewards/*`) |
| Service | 1,245 LOC (`points-rewards-service.ts`) |
| API routes | 35 matching points/reward/gamif |
| **Tables** | **0** — no migration creates `points_balances` |

Eight screens, thirty-five routes, twelve hundred lines of service, zero tables.
The break is at exactly one layer. If the pattern holds across the other 19 —
**to be verified, not assumed** — this is predominantly **schema recovery**
(deriving tables from the queries the code already makes), not feature
invention. `TASK-GMF-02` in the master plan is marked `[x]` complete with
detailed evidence for this feature; it cannot run.

### D-sequence — Verification tooling first, then features

M0 environment → M0.5 schema parity → M1a endpoint sweep → **then** the 20
features, landing into a harness that catches each one automatically. Building
features first means 20 blind builds and discovering at the end which never
wired up — the exact process that produced "125/125 with evidence" for features
that cannot run.

### D-research — Always research before building (standing rule)

Not advisory. Before any feature, a written prior-art note covering: the concept
**and its synonyms** (grep-by-name is a documented trap in this repo), the
`audit:reachable-services` classification, the **import graph** rather than
filename matches, migrations for an existing table under a different name, and
**both** web and mobile. No code until that note exists.

Justified by four duplicate services already found in this codebase —
`GoodwillLetterService`, `CreditBuilderLoanService`, `student-loan-service`,
`documents/document-service` — each shadowing a live implementation under a
different name. This rule immediately paid: gamification was one step from being
treated as greenfield when eight screens already existed.

### D-feature-done — Five mechanical conditions

A feature is built only when all five hold. Anything less is "added to the pile
of things that look built":

1. schema **derived** from the queries the service already makes, not invented
2. a route that actually calls the service — `audit:reachable-services` green
3. a screen reachable **by clicking**, not merely by URL — `audit:reachability`
   green (this is the `/investments/crypto/[coinId]` failure: it renders
   perfectly and no user can get to it)
4. no fabricated data — `audit:screen-data`, `audit:mocks` green
5. arrives in the dogfood sweep; its endpoints pass the endpoint sweep

### D-database — Apply the migrations to the **existing** project. Do not rebuild

The rebuild question was posed on the assumption that the hosted project held
something worth preserving or replacing. **Read-only inspection showed it does
not:**

| | |
|---|---|
| Tables exposed via PostgREST | **24** (several are views) of the **210** migrations create — **193 absent** |
| Rows | **0 in every table** except `profiles` = **2** |
| Auth users | **2**, both the operator's own accounts |

So `CLAUDE.md`'s "live-schema drift" launch condition understates it: **the
migrations were essentially never applied.** A new project buys nothing (there
is nothing to escape) while costing the project ref, the two accounts, and every
piece of Vercel and env wiring already pointed at it. Verify the 108 migrations
locally in M0.5, then apply them to the existing project.

The operator's instinct to check before destroying was correct; it found the
opposite of what both parties expected.

### D-launch-bar — Everything. Nothing excluded

- every web and mobile route **arrives** — enforced, not reported, zero `UNMEASURED`
- every API verb exercised — authed, unauthed, cross-user, no 5xx
- all 21 audit gates green with **nothing skipped** (`audit:cascade` today exits
  0 when it cannot measure — that is green-by-absence and must fail instead)
- **zero fabrication** on both platforms
- the 12 named journeys pass on a **real** session, Stripe in test mode
- CI blocks deploys via the `needs:` graph — not merely by removing
  `continue-on-error`, since `deploy-production.needs: [build]` and `e2e` is a
  sibling, so today the deploy ignores it entirely
- `npm audit` clean at `--audit-level=high` (executed 2026-08-31: **34 — 1
  critical, 19 high, 10 moderate, 4 low**)
- the 20 features built, each clearing D-feature-done
- **plus, explicitly not excluded:** load/performance, i18n, offline, penetration
  testing, and **Android** (adds an emulator lane; the mobile harness is
  iOS-simulator only today, so one number has been standing for two platforms)

## Consequences

**Negative, stated plainly.** This is now a feature-build program as much as a
verification program, and it is large. M0/M0.5 produce no visible product and
will look like nothing is happening. The 204-web / 232-mobile denominators grow
as features land, so the meaningful metric becomes the ratio and the
zero-fabrication count, not the totals. i18n and penetration testing are not
purely engineering tasks — i18n needs target locales and a translation source;
a pentest normally needs a third party, and automated scanning is not a
substitute for one.

**Positive.** The break being at a single layer for gamification suggests the
20-feature scope is far smaller than "20 features" implies. And local-only means
287 mutating verbs can never touch anything real.

## Open inputs still required from the operator

1. **Sandbox credentials** — Stripe (test + CLI webhook signing), Plaid, Resend,
   AWS S3 or LocalStack, Alpaca paper. Plus stable generated values for
   `JWT_SECRET`, `CSRF_SECRET`, `ENCRYPTION_KEY`, `BANK_TOKEN_ENCRYPTION_KEY`,
   `CRON_SECRET`, `EMAIL_UNSUBSCRIBE_SECRET`, `IP_HASH_SALT`. AI stays mocked at
   the network boundary in all sweeps.
2. **i18n target locales** and who supplies translations.
3. **Penetration testing** — third party, or automated scanning only?
4. **Whether `NEXT_PUBLIC_E2E_AUTH_BYPASS` is set in any Vercel environment
   today.** It is a `NEXT_PUBLIC_` variable, therefore inlined into the client
   bundle; if set in production, every user is `E2E_USER`. Two sites:
   `useAuth.ts:48` and `ChatInterface.tsx:44`, the latter setting
   `setUserId("e2e-user")` beneath a comment reading `// ZERO TRUST: Verify
   authentication`.
5. **Merging the 297 commits** on `fix/restore-from-pre-deletion-state` into
   `main` — deferred until M4, when CI can actually vouch for the branch.

## Revisit triggers

- If the single-broken-layer pattern does **not** hold across the other 19
  services, D-scope's cost estimate is wrong and the triage question reopens.
- If M0.5's parity check shows the 108 migrations cannot build a working schema,
  D-database reopens — a clean lineage would then be the cheaper option.
- If the endpoint sweep's first run exceeds the halt threshold (25 parked items),
  the program pauses for re-planning rather than continuing.
