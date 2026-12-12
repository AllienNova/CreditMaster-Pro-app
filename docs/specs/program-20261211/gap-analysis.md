# Gap analysis — Program 2026-12-11

One register, sorted by severity. Each row points to its source report, where the full evidence,
exploit scenario and fix sketch live. Rows marked **(lead-verified)** were re-checked by the lead
against source on 2026-12-11; the rest rest on the cited subagent's evidence.

Severity: P0 blocking (security, data loss, money, legal), P1 high, P2 medium, P3 low.
Sources: SEC = security-findings.md / security-findings-part2.md; INT = integration-review.md;
CR/TR/PL/AG = regulatory-review.md; F = current-architecture.md; RI = route-inventory.md;
ST = smoke-test-report.md.

## P0 (11)

| ID | Category | Gap | Evidence | Source | Fix sketch | Task |
|---|---|---|---|---|---|---|
| G-001 | Secret | App Store Connect private key tracked in git and pushed to `origin/main` **(lead-verified)** | `mobile-app/credentials/asc_api_key.p8`, commit `8e5481d`; `.cer`, CSR, `.mobileprovision` tracked alongside | SEC-001 | Owner revokes and reissues; untrack folder; history purge only with owner approval | R-SEC-01 |
| G-002 | AuthZ | FND-001 deny-by-default off and fails open on flag-read error | `20260516000000_feature_flags.sql:15`; `src/lib/flags/edge.ts`; `src/middleware.ts:256` | SEC-002 | Soak, flip, fail closed in production | R-SEC-02 |
| G-003 | Trading safety | Kill switch writes `autonomous_enabled`; executor and poller read `operating_mode`; write failure swallowed **(lead-verified)** | `autonomous-executor.ts:53,380,382-384`; `standalone-server.ts:86-88` | SEC-012 | Single `trading_halted` column checked in all three; RPC; no swallow | R-TRD-01 |
| G-004 | Trading safety | Mode lookup failure falls back to GUIDED with live orders; checklist error lets order proceed | `pctt-trading-service.ts:381-403,460-465` | SEC-013 | Fail closed | R-TRD-01 |
| G-005 | Regulatory | Live orders through one platform Alpaca key, `paperTrading: false`; per-trade credits **(lead-verified)** | `src/app/api/trading/orders/route.ts:365-379` | TR-01, TR-02, INT-007 | Flag `trading_live_orders` off, fail closed; counsel; per-user accounts later | R-TRD-02, R-TRD-06, D3 |
| G-006 | Regulatory | GUIDED/AUTONOMOUS read as personalized advice; adviser status undetermined | regulatory-review.md TR-03 | TR-03 | Counsel; until then live off and NC-05 framing | D3 |
| G-007 | Regulatory | Dispute quotas billed in advance; no 1679c statement; no 1679d contract/3-day cancel; framing likely CRO | CLAUDE.md §10; regulatory-review.md CR-01..CR-05 | CR-01..05 | Owner + counsel choose ADR-0027 posture A or B | D4, R-CR-02 |
| G-008 | FCRA | Every bureau pull sends `consumer_consent: true`, purpose `ACCOUNT_REVIEW` as constants **(lead-verified)** | `credit-bureau-service.ts:612-613` | INT-014 | Flag pulls off; consent row per pull; purpose from request type | R-CR-01 |
| G-009 | Secret | Raw Plaid SDK errors logged; may carry `PLAID-SECRET` and access tokens (not reproduced) | integration-review.md INT-004 | INT-004, SEC-005 | Redacting error wrapper; reproduce in sandbox first | R-PLD-02a, R-PLD-02b |
| G-010 | Claims | Hardcoded success rates (42-72%) and point gains with no source; `audit:claims` misses them | regulatory-review.md CR-05, AG-01 | AG-01 | Remove; extend claims gate to numeric literals | R-CR-03 |
| G-011 | Program blocker | Working tree red: 24 web type errors, 6 Jest suites, all in another session's uncommitted credit-repair work, incl. deletion of `src/lib/disputes/letter-templates.ts` **(lead-verified)** | smoke-test-report.md; `git status` 2026-12-11 | ST | Owner decides: finish and commit, or park on a branch (D1) | D1 |

## P1 (33)

| ID | Category | Gap | Source | Task |
|---|---|---|---|---|
| G-012 | Plaid | Webhook URL `/plaid/webhook` vs route `/plaid/webhooks` **(lead-verified)** | INT-001, SEC-004 | R-PLD-01 |
| G-013 | Plaid | Mobile Hosted Link reads `public_token` from redirect; cannot complete | INT-002 | R-PLD-03 |
| G-014 | Plaid | Routes accept access tokens, user token or webhook URL from body | INT-003 | R-PLD-02b |
| G-015 | Plaid | `/transactions/get`, first page only | INT-005 | R-PLD-04 |
| G-016 | Plaid | No timeout, retry, 429 backoff, circuit breaker | INT-006 | R-PLD-02b |
| G-017 | Plaid/GDPR | Erasure likely deletes token without `/item/remove` (needs verification) | SEC-006 | R-PLD-05 |
| G-018 | Supply chain | 69 vulns (3 critical, 26 high); prod critical in `next`; CI audit `continue-on-error` | SEC-003, ST | R-DEP-01 |
| G-019 | Trading | Only `paperTrading: true` default stands between AUTONOMOUS and a live order | SEC-014 | R-TRD-02 |
| G-020 | Trading | GUIDED confirmation returned after `placeOrder` | SEC-018 | R-TRD-03 |
| G-021 | Trading | Pre-market check reads a kill switch never loaded from DB | SEC-022 | R-TRD-01 |
| G-022 | Trading | Regulatory gates take client inputs, pass on missing data, skipped on autonomous path | TR-06 | R-TRD-04 |
| G-023 | Trading | PDT gate enforces replaced FINRA rule (effective 2026-06-04) | TR-07 | R-TRD-04 |
| G-024 | Trading | Suitability / client profile before advice: unknown | TR-04 | D3 |
| G-025 | Broker | Alpaca: no timeout/retry/429/breaker; WS swallows errors, socket per request | INT-008 | R-TRD-05 |
| G-026 | Broker | DriveWealth OCO placed as two unlinked orders | INT-011 | R-TRD-05 |
| G-027 | Credit repair | Bureau submission live while Terms deny it **(lead-verified)** | CR-07 | R-CR-01 |
| G-028 | Credit repair | State credit-services-org laws (registration, bond) unknown | CR-14 | D4 |
| G-029 | Bureaus | No timeout/retry/idempotency; SSN column absent so pulls send empty SSN | INT-015 | R-CR-04 |
| G-030 | GLBA | No written security program; no FTC 30-day notice path | PL-01, PL-02 | R-CMP-01 |
| G-031 | AI | AIML-style ids sent to vendor SDKs; retired fallback id; 400/404 non-retryable | F1, INT-016 | R-AG-02 |
| G-032 | AI | `AIOrchestrator` calls AIML with primary model only, no fallback | F2 | R-AG-04 |
| G-033 | AI | `/api/ai/consensus` open proxy: no rate limit, no credit charge | F3 | R-AG-03 |
| G-034 | AI | Action executor reports goals/budgets created without saving | F4, SEC-019 | R-AG-06 |
| G-035 | AI/PII | Redaction only in two chat engines and orchestrator | SEC-015 | R-AG-04 |
| G-036 | AI/PII | Tax images (SSNs) sent to OpenAI unredacted, separate client | SEC-016, F9 | R-AG-00, R-AG-08 |
| G-037 | Onboarding | Web never calls `POST /api/onboarding/complete` **(lead-verified)** | RI §1.5 | R-DOG-02 |
| G-038 | Project rule | Image generation lists Flux, Stable Diffusion, Imagen (forbidden by `.claude/rules/03-image-generation.md`), in `src/lib/model-router.ts:167` and `scripts/assets/lib/models.ts:29-31`, `spec.ts:11` (critic-verified) | F10 | R-AG-09 |
| G-039 | Regulatory | Mobile lacks the CROA disclosure the web layouts carry | CR-15 | R-CR-06 |
| G-040 | FCRA | Written-instruction capture per report pull missing (FCRA 604(a)(2)) | CR-12 | R-CR-01 |
| G-041 | Regulatory | Consumer-sends human-in-the-loop holds except CR-07; per-letter send action not recorded | AG-02 | R-CR-06 |
| G-042 | Onboarding | No email-verification step in web or mobile; local `enable_confirmations=false` (`supabase/config.toml:226`), hosted setting unverified. P1 because unverified emails reach financial data | RI §1.5 | R-DOG-02b |
| G-043 | Regulatory | Checkout still sells dispute quotas and AI-letter credit packs (`src/lib/payment/stripe-service.ts:156,172`) before D4. **Owner accepted the risk 2026-12-12 (D9 b), delivery-plan.md §8** | CR-02, critic F-011 | accepted (D9) |
| G-044 | Ops | No error tracker, alerting or SLOs for a money/trading system; kill-switch fire and halt-write failure unalerted | INT-020, critic F-009 | R-OBS-01 |

## P2 added after critic cycle 1

| ID | Gap | Task |
|---|---|---|
| G-045 | Dogfood harness: no screenshots, axe, keyboard, interactions, full request log; missing merge script; stale ports (RI §2, §4.7) | R-DOG-01 |
| G-046 | `agent_runs` output (financial data) needs retention and GDPR erasure coverage | R-AG-11 |

## P2 and P3 (counted, tracked in source reports)

- P2: SEC-007, SEC-008, SEC-009, SEC-017 (downgraded from P1: `llmTradingEngine` has no production caller, lead-verified `src/lib/trading/index.ts:70`), SEC-019, SEC-020; INT-009, 010, 012, 013, 017, 018, 020, 021, 022, 024; F5..F8, F12; CR-08, 10, 11; TR-08..TR-11; PL-03, PL-04; AG-03, AG-04; mobile coverage 47% vs 80% floor (ST). **Total 35** (email verification moved to P1 as G-042; tooling gaps now G-045). Fixed when in scope and 10 minutes or less, else deferred to M4 with this list as the record.
- P3: SEC-010, SEC-011, SEC-021; INT-019, 023; F10 residue, F11; CR-09, CR-13; TR-05, TR-12; PL-05; AG-05. **Total 13.**

## Architectural drift

- CLAUDE.md "5-layer security" lists output validation and audit logging for AI; reality: Zod validation only in trading agents and compliance review (F7), no per-call audit (INT-018).
- CLAUDE.md "3-layer AI architecture" (AIMLService → ModelRouter → AIOrchestrator); reality: four parallel paths (F6).
- CLAUDE.md banner "32 vulns, 1 critical"; measured 69 / 3 critical (ST).
- ADR-0005 accepted a market-data vendor; routes still use Alpha Vantage → Polygon (INT-013).
- Terms say no bureau contact; code submits (CR-07).

## Scope not reviewed this run (turn budgets)

Not covered by any stream, so absence of findings here means nothing:
- `/api/trading/modes/graduate` server-side criteria enforcement (security-findings-part2.md "Not reviewed" 5).
- Model-call PII handling inside `src/lib/credit-repair/*` and `src/lib/student-loan-*` specifically (covered generically by R-AG-04 port-wide redaction).
- Status of older SF-07/09/11 items in `docs/specs/security-findings.md`.
- Redocly lint of the six derived contracts.
These and the remaining not-reviewed items (gitleaks full-history scan, account numbers in logs, `src/lib/trading/agents/*` inputs, Plaid income/investments routes) are task R-SEC-03 (M1, M), recorded before M3 starts.

## Missing contracts

Derived this run (unreviewed by owner, condition for acceptance): `contracts/plaid.yaml`, `trading-orders.yaml`,
`market-data.yaml`, `credit-bureau.yaml`, `ai-chat.yaml`, `payments-stripe.yaml`. Not linted (Redocly run denied;
YAML parse and `$ref` resolution checked by the subagent). Agent runtime port is internal; its TypeScript
interface is the contract (architecture.md §2, ADR-0024).

## Missing ADRs

Written this run: ADR-0024..ADR-0030 (all Proposed).

## Revision History

- 2026-12-11: created from seven subagent reports plus lead verification.
- 2026-12-11: critic cycle 1: added G-039..G-044 (P1) and G-045..G-046 (P2); restored email verification to P1 with reason; R-SEC-03 scope expanded.
- 2026-12-12: G-043 accepted by owner (D9 b).
