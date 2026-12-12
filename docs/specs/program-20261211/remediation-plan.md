# Remediation plan — Program 2026-12-11

Every task names the gap(s) it closes (gap-analysis.md) and the requirement(s) it serves
(product-spec.md). Sizes (hypothesis, one engineer driving agents): **S = 0.5 day, M = 1-2 days,
L = 3-5 days.** Milestone totals in delivery-plan.md §1 are sums of these sizes.
Profile: CRITICAL for every R-SEC, R-TRD, R-CR, R-PLD, R-AG and R-OBS task; FAST for R-DOG harness
scripts. Every task: bug fixes start with a reproducing test; changed-code coverage ≥ 85% (100% branch
on auth, PII, webhook paths); lint, types, focused tests, build. Every migration has a down migration
run against a copy first (global data-integrity rule).

## Effort × impact

| | Low effort | Medium effort | High effort |
|---|---|---|---|
| High impact | R-SEC-01, R-TRD-02, R-TRD-06, R-CR-01, R-CR-03, R-CR-05, R-AG-00, R-PLD-02a, R-PLD-01 | R-TRD-01, R-DEP-01, R-OBS-01, R-PLD-00 | R-AG-04, R-AG-07*, R-DOG-03..05, R-DOG-09 |
| Medium impact | R-AG-03, R-AG-09, R-AG-11, R-CR-06 | R-TRD-03, R-TRD-04, R-PLD-03..05, R-AG-10 | R-TRD-05, R-CR-02 |
| Low impact | P2 items ≤ 10 min | rest of P2 | P3 (deferred) |

## M0 — Unblock (owner actions)

| ID | Gap | Task | Owner | Deadline | Acceptance |
|---|---|---|---|---|---|
| R-OWN-01 | G-011 | Decide D1: other session's red credit-repair WIP finished+committed or parked on a branch | Owner | 2026-12-15 | `git status --short` shows no credit-repair paths; `npm run type-check` exit 0 on program base |
| R-OWN-02 | G-001 | Revoke the App Store Connect key; new one into EAS secrets or Doppler | Owner | 2026-12-15 | Owner confirms old key revoked |
| R-OWN-03 | — | Doppler project `fynvita` (dev/stg/prd): OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY, PLAID_CLIENT_ID, PLAID_SECRET (sandbox), PLAID_ENV=sandbox | Owner | 2026-12-18 | `doppler secrets --only-names` lists the six in `dev` |
| R-OWN-04 | G-005..G-007, G-024, G-028 | Engage counsel with regulatory-review.md questions | Owner | 2026-12-22 | Counsel engaged; D3/D4 deadlines confirmed |
| R-OWN-06 | ADR-0033 | Import the newer Strativion Package version from the other machine into `docs/strativion-autonomous-trading-package/` through its governance process | Owner | 2026-12-22 | Package version and manifest hash committed; every trading task reading the package unblocked |
| R-D1-01 | G-011 | (Engineering, first slice) Finish review-1792706547 slices 9c/9d to their spec (ADR-0019, ADR-0020) and commit as their own slice | Eng | first | `npm run type-check` exit 0; the 6 failing suites green; focused tests on changed files; build |
| R-OWN-05 | NFR-003 | Submit ZDR requests to OpenAI, Anthropic and Google (Gemini API, the tax-extraction vendor); file each written response | Owner | 2026-12-31 | Written vendor responses filed in `docs/compliance/` |

## M1 — Stop the bleeding (P0 containment + observability) — 7 S, 6 M

| ID | Gap | Task | Size | Acceptance |
|---|---|---|---|---|
| R-SEC-01 | G-001, SEC-009 | `git rm --cached -r mobile-app/credentials/`; ignore rule; inspect `.env.production.example` values (a real service-role key escalates to P0 and to the owner); history purge only with owner approval (D2) | S | `git ls-files mobile-app/credentials` empty; `git check-ignore` matches; SEC-009 verdict recorded |
| R-SEC-02 | G-002 | Production fails closed on flag-read error for `auth.deny_by_default`; soak plan; documented rollback (flag false + redeploy) | M | Test: flag fetch throws → unlisted `/api/*` denied in production; `audit:auth`, `test:auth-negative` pass |
| R-SEC-03 | unreviewed scope | Review: `/api/trading/modes/graduate` criteria; credit-repair and student-loan model-call PII; gitleaks full-history scan; account numbers in logs; `src/lib/trading/agents/*` inputs; Plaid income/investments routes; older SF-07/09/11 | M | Findings or "none, with evidence" per item in gap-analysis.md |
| R-TRD-01 | G-003, G-004, G-021 | Migration `trading_halted` (+down); kill-switch RPC sets halt and `operating_mode='watch'`; executor, poller, `executeTrade`, pre-market check read it; lookup/checklist errors block; no swallowed write | M | Tests: halt stops scheduler within one poll; lookup error refused; checklist error refused; RPC failure surfaces and alerts |
| R-TRD-02 | G-005, G-019 | Delete platform-key live branch (`orders/route.ts:364-379`); live requires per-user credential AND `trading_live_orders` (fail closed) | S | Block-proof on BOTH the orders route and the autonomous executor / PCTT path: flag ON, no per-user credential → refused, `ALPACA_API_KEY` never read (spy); `ALPACA_API_KEY`/`ALPACA_API_SECRET` removed from `src/lib/trading/autonomous/deploy/fly.toml:45-46` and its README; grep for platform Alpaca key reads outside paper/market-data = 0 |
| R-TRD-06 | G-005 (TR-02) | Remove `trade_execution` credit charge (`credit-costs.ts:5`) and its deduction in the orders route | S | Test: paper and live orders debit no credits |
| R-CR-01 | G-008, G-027, G-040 | Flags `credit_bureau_submit`, `credit_bureau_pull` (off outside sandbox); consent row with written-instruction capture per pull; purpose from request type | M | Off → 404; on without consent row → 403; purpose never constant (test); consent-table migration has a down migration run on a copy |
| R-CR-03 | G-010 | Remove unsourced success-rate and point-gain literals; extend `audit:claims` to numeric success/score claims | S | `audit:claims` fails on a planted literal and passes on the tree |
| R-CR-05 | G-043 | **Withdrawn 2026-12-12:** owner chose D9 (b), sell AI letters in beta; risk accepted in delivery-plan.md §8 | — | — |
| R-CR-07 | Q8 | Protocol Library research: every Case Type across every CRA on the CFPB list, every lawful Remedy (incl. uncommon), Prohibited Tactics; each with primary-source citation; packaged for counsel review | L | Library document with a citation per entry; counsel review requested |
| R-AG-00 | G-036 | Flag `tax_doc_extraction` off (fail closed) so no SSN-bearing image reaches any vendor | S | Route returns 404/disabled; vendor client never constructed (spy) |
| R-PLD-02a | G-009 | Stop logging raw Plaid errors: log only `{error_code, error_type, request_id, status}` (shape exists in 41 and 52) | S | Test: captured log for a thrown Plaid error contains no header or token fields |
| R-DEP-01 | G-018 | Upgrade `next` and other prod critical/high; CI audit blocking at `high` | M | `npm audit --omit=dev --audit-level=high` exit 0; CI fails on a planted advisory (dry run recorded) |
| R-OBS-01 | G-044 | Error tracker + structured log sink (Sentry, already referenced but commented out per INT-020); alerts on kill-switch fire, halt-write failure, webhook signature failures, vendor circuit open; SLOs (§ delivery-plan 6); runbooks incl. `BANK_TOKEN_ENCRYPTION_KEY` rotation | M | Test alert fires in staging for each event; SLO dashboard exists |

## M2 — Baseline dogfood (find what is broken before migrating) — 6 S, 3 M, 7 L-units (R-DOG-03 and R-DOG-04 count 2 each), 1 timebox

| ID | Gap | Task | Size | Acceptance |
|---|---|---|---|---|
| R-PLD-00 | ADR-0030 step 5 | Upgrade `plaid` 41 → 52 first, before other Plaid work | M | Gates green; Plaid route tests pass on 52 |
| R-PLD-02b | G-009, G-014, G-016 | Redacting wrapper `src/lib/plaid/errors.ts` on 52's error shape; drop body-supplied tokens/URLs; timeout, retry on 429/5xx | S | Sandbox-produced error: no secret or token in log; per-route tests |
| R-PLD-01 | G-012 | One webhook URL constant; JWT/JWK verify with expiry and replay | S | Sandbox `fire_webhook` reaches handler; invalid/expired/replayed rejected |
| R-PLD-03 | G-013 | Mobile Hosted Link completes via `/link/token/get` | M | iOS simulator links sandbox `user_good`; accounts visible |
| R-PLD-04 | G-015 | `/transactions/sync` with cursor (+down migration), `has_more` loop | M | 3-page test; sandbox item shows all transactions |
| R-PLD-05 | G-017 | Erasure calls `/item/remove` before row delete | S | Sandbox erase → `/item/get` errors |
| R-DOG-01 | G-045 | Harness per ADR-0028 / RI §4.7 incl. role matrix (free, standard, pro, family, admin, super_admin, fresh, other) | L | 5-route trial produces all evidence; planted broken button FAILS |
| R-DOG-02 | G-037 | Web onboarding calls `POST /api/onboarding/complete`; login redirects un-onboarded users to `/onboarding`; connect step treats a 404 from the flagged bureau pull as "skip" with copy | S | Journey asserts `onboarding_completed=true`; redirect test; connect step passes with pull flag off |
| R-DOG-02b | G-042 | Email verification step on web and mobile (Supabase confirmations on in staging) | S | Journey: unverified user cannot reach dashboard |
| R-DOG-03 | FR-001 | Web: 203 pages × allowed roles, 7 batches (RI §4.4), plus visual review of every screenshot set against `docs/design/CONSTITUTION.md` by a fresh-context visual-verifier with a per-route verdict | 2 × L | 203/203 PASS or filed finding; visual verdict per route |
| R-DOG-04 | FR-002 | Mobile full parity (D8): 233 screens on iOS simulator AND Android emulator, signed in against local backend, screenshot + one declared interaction + accessibility-label check each; journeys 1-7 on both | 3 × L | 233/233 PASS or finding on each platform |
| R-DOG-05 | FR-004 | Journeys 1-7 (RI §4.5; passkey expected 404 per ADR-0023) | L | 7/7 run with DB assertions; failures filed |
| R-DOG-09 | FR-004 | Journey 8: cross-user probes over all 283 mutating handlers, built on `audit:idor` | L | 283 handlers probed; any cross-user success is a P0 finding |
| R-DOG-06 | FR-003 | API coverage report from request logs | S | 578 handlers: exercised / not-exercised-with-reason |
| R-DOG-07 | findings | Fix P0/P1 dogfood findings; P2 ≤ 10 min | timebox 10 days, owner checkpoint at day 5 | Re-run of affected routes PASS; remainder reprioritized by owner in writing |

## M3 — Agent runtime (ADR-0024, ADR-0025, ADR-0030) — 3 S, 9 M, 3 L

| ID | Gap | Task | Size | Acceptance |
|---|---|---|---|---|
| R-AG-01 | — | Spike: each adapter runs one agent in a Vercel preview function; cold start, memory, disk; ADK fallback host (Cloud Run container) costed if it fails | M | Spike report with numbers; ADR-0024 revisit triggers evaluated |
| R-AG-02 | G-031 | SDK upgrades (ADR-0030 steps 2-4); `model-ids.ts`; OpenAI and Gemini ids from `models.list()` | M | Gates green per commit; saved `models.list` output |
| R-AG-03 | G-033 | `/api/ai/consensus`: rate limit, credit charge, schema on `options` | S | 429 after limit; credits debited once |
| R-AG-04 | G-032, G-035 | Port per `contracts/agent-runtime.md`; all four paths routed through it | L | Grep: zero vendor SDK or AIML imports outside `src/lib/agents/adapters/`; adapter contract suite green |
| R-AG-05 | NFR-001 | Ledger tables (+down) and per-user budget | M | Migration up/down on copy; over-budget call refused |
| R-AG-06 | G-034 | Tool broker with effect classes and confirm tokens; action executor writes for real or is removed | M | Write tool without token refused; created goal row exists |
| R-AG-07a | FR-006 | Trading specialists x7 + arbiter → OpenAI Agents SDK, eval set | L | Eval ≥ legacy baseline on the set |
| R-AG-07b | FR-006 | Financial chat + intents → Anthropic | M | Eval ≥ baseline; confirm-token flow tested |
| R-AG-07c | FR-006 | Letters + compliance review → Anthropic | M | Eval ≥ baseline; compliance review on by default (AG-03) |
| R-AG-07d | FR-006 | Consensus / signal generator → ADK parallel agent | M | Eval ≥ baseline |
| R-AG-07e | FR-006 | 10+ one-shot engines → cheapest passing adapter | L | Eval per engine recorded |
| R-AG-08 | G-036 | Tax extraction: local OCR + SSN/TIN redaction before any vendor call, OR vendor with written ZDR/DPA (R-OWN-05) confirmed first; `tax_doc_extraction` stays off until one holds | M | Local-OCR path: payload spy asserts no image part in any vendor request and no SSN/TIN pattern in its text parts. ZDR path: flag-on requires a recorded ZDR/DPA document id for the configured vendor (config test). The same rule is stated in FR-007, architecture.md §5 and contracts/agent-runtime.md §3 |
| R-AG-09 | G-038 | Replace Flux/SD/Imagen with Nano Banana in `src/`, `scripts/` (incl. `scripts/assets/lib/models.ts:29-31`, `spec.ts:11`) and `mobile-app/` | S | `grep -riE "flux|stable.?diffusion|imagen|dall-?e|midjourney"` over src, scripts, mobile-app (tests included) = 0 |
| R-AG-10 | FR-006 | Production rollout: per-agent flag `agent_adapter.<id>` reverting to legacy path; canary 10% → 50% → 100% per family on owner-approved deploys; auto-revert if error rate > 2% or p95 > 2× baseline over 1 h | M | Each family at 100% in production with 7 days inside thresholds; revert drill recorded |
| R-CR-08 | ADR-0031 | Domain model: Finding, Case (1..n Findings of one Case Type), Dispute linked to Case, recipients extended to every CRA, furnishers, collectors, inquirers; `sent_by_user_at`; migrations with down + copy run | M | Migration up/down on copy; RLS tests per table |
| R-CR-09 | ADR-0032 | Report Audit extraction: PDF text + OCR, per-CRA parsers (Nationwide and Specialty), redaction guardrail; encrypted originals with retention + erasure | L | Golden fixtures per CRA; spy test: no SSN/DOB/full account number in any vendor payload |
| R-CR-10 | Q4, Q12 | Report Audit agent producing Findings with Case Type and evidence; eval set per Case Type | L | Eval precision/recall per Case Type recorded; gate per release |
| R-CR-11 | ADR-0031 | Repair Protocol runner and Repair Agents: steps (Remedies, statutory waits), branch rules, confirm tokens for Case open and paid letters, Prohibited Tactics refusal, outcome per step; protocols versioned; go-live flag off until counsel signs the Protocol Library | L | Tests: no Case or paid letter without token; refusal test per Prohibited Tactic; step outcome rows |
| R-AG-11 | G-046 | `agent_runs` output retention (90 days, then hashed) and inclusion in GDPR erasure cascade (ADR-0004) | S | Erasure test removes the user's agent rows |

## M4 — Trading, broker and credit-repair refresh — 0 S, 6 M, 1 L (R-CR-02 sized after D4)

| ID | Gap | Task | Size | Acceptance |
|---|---|---|---|---|
| R-TRD-03 | G-020 | GUIDED confirm token before `placeOrder` | M | No token → no `placeOrder` |
| R-TRD-04 | G-022, G-023 | **Superseded by R-TRD-11** (Admission Sequence from the Strativion Package, ADR-0033) | — | — |
| R-TRD-05 | G-025, G-026 | Alpaca/DriveWealth timeouts, retry, `client_order_id`, OCO linking, WS reconnect; DriveWealth host (INT-010) | L | Paper integration test: place, cancel, linked OCO; one leg fill cancels the other |
| R-CR-02 | G-007 | Implement D4 posture incl. disclosures and billing; new ADRs | after D4 | Written when D4 lands |
| R-CR-04 | G-029 | Bureau clients: timeout, retry, idempotency key on submit; SSN handling per D4 | M | Tests; sandbox call if the vendor offers one (unverified) |
| R-CR-06 | G-039, G-041 | Mobile CROA disclosure layout (port web `croa` notice); consumer-sends confirmation step recorded per letter | M | Mobile screens show notice (dogfood check); letter rows record user send action |
| R-TRD-07 | ADR-0034 | `BrokerAccount` port (Paper, Linked, Fynvita); Alpaca Connect OAuth for Linked accounts; per-user encrypted credentials | L | Sandbox: link, read positions, paper and sandbox order through the port |
| R-TRD-08 | ADR-0034 | Alpaca Broker API: account opening with Alpaca KYC, funding status, orders through the port | L | Broker API sandbox account opened and traded |
| R-TRD-09 | ADR-0034 | Aggregator evaluation ADR, then other-broker trading through the chosen path | M + L | ADR accepted; sandbox order at one non-Alpaca broker or UNMEASURED with reason |
| R-TRD-10 | ADR-0034 | Holdings at any broker via Plaid Investments (tables, screens web + mobile) | M | Sandbox investments item shows holdings on both platforms |
| R-TRD-11 | ADR-0033 | Admission Sequence (7 gates) from the pinned Strativion Package; rebuild `law-definitions.ts` from `law.catalog.yaml`; drift test; `orders.admission_package_version`; supersedes R-TRD-04 | L | Test per gate incl. fail-closed; drift test fails on a planted threshold change |
| R-TRD-12 | ADR-0034 | AUTONOMOUS live opt-in recorded with user Risk Limits inside package maxima | M | Live AUTONOMOUS without opt-in refused; limit above maximum refused |
| R-PLD-06 | NC-08 | Plaid consent and data-rights centre: purpose, last refresh, revoke, annual reauthorization, web + mobile | M | Dogfood journey revokes an item; `/item/get` errors |
| R-CMP-01 | G-030 | Draft GLBA written security program and FTC 30-day notice runbook | M | Document exists; owner sign-off pending |
| R-P2 | P2 list | P2 items ≤ 10 min fixed; rest listed deferred | M | P2 list annotated fixed/deferred |

## M5 — Final dogfood and new capabilities

| ID | Task | Size | Acceptance |
|---|---|---|---|
| R-DOG-08 | Re-run R-DOG-03/04/05/09/06 on the post-M4 tree | 12-20 days (hypothesis: harness exists; ~60% of M2 runtime) | FR-001..FR-004 met; product-spec §5 metrics |
| R-NC-xx | Capabilities owner picks from NC-01..NC-08 (D5), each with its own spec | per spec | per spec |

## Requirement traceability

| Requirement | Tasks |
|---|---|
| FR-001 | R-DOG-01, R-DOG-03, R-DOG-08 |
| FR-002 | R-DOG-04, R-DOG-08 |
| FR-003 | R-DOG-06 |
| FR-004 | R-DOG-05, R-DOG-09 |
| FR-005 | R-DOG-02 |
| FR-006 | R-AG-04, R-AG-07a..e, R-AG-10 |
| FR-007 | R-AG-04, R-AG-00, R-AG-08, R-OBS-01 |
| FR-008 | R-AG-06 |
| FR-009 | R-AG-02, R-OWN-03 |
| FR-010 | R-PLD-00..05 |
| FR-011 | R-TRD-01, R-TRD-02, R-TRD-06 |
| FR-012 | R-TRD-11 |
| FR-013 | R-CR-01, R-CR-03, R-CR-06 |
| FR-014 | all M1-M4 tasks; gap-analysis.md |
| FR-015 | R-DEP-01, R-AG-02, R-PLD-00 |
| FR-016 | R-AG-09 |
| FR-017 | R-TRD-05 |
| FR-018 | R-AG-07a..e |
| FR-019 | (COULD; none this program) |
| FR-020 | R-OBS-01 |
| FR-021 | R-DOG-02b |
| FR-022 | R-CR-09, R-CR-10 |
| FR-023 | R-CR-07, R-CR-08, R-CR-11 |
| FR-024 | R-CR-07, R-CR-11 |
| FR-025 | R-CR-11 |
| FR-026 | R-TRD-11, R-OWN-06 |
| FR-027 | R-TRD-07..10, R-TRD-12 |
| FR-028 | R-PLD-06 |

## Critical path

`R-OWN-01 → R-OWN-03 → R-DEP-01 (longest M1 item with R-OBS-01) → R-PLD-00 → R-DOG-01 → R-DOG-03/04/05/09 (parallel subagents) → R-DOG-07 → R-AG-01 → R-AG-02 → R-AG-04 → R-AG-07a..e → R-AG-10 → R-TRD-04/R-TRD-05 → R-DOG-08`.
Legal branch in parallel: `R-OWN-04 → D3/D4 → R-CR-02` (does not block M3; blocks paid dispute features and live trading).

## Tracking

- Closing all P0 and P1 = launch-readiness candidate for M1 beta, re-audited by a fresh run of this skill.
- Every task commit references its R- and G- ids.

## Revision History

- 2026-12-11: created.
- 2026-12-11: revised after critic cycle 1 (F-001..F-011 and P2s): R-AG-00, R-AG-08 acceptance, R-TRD-02 per-user credential, R-TRD-06, R-PLD-00 first, R-PLD-02 split, R-DOG roles/visual review/Android/journey 8, R-DOG-07 timebox, R-AG-07 split, R-AG-10 production rollout, R-AG-09 scope, R-OBS-01, R-CR-05, R-CR-06, R-AG-11, R-OWN-05, deadlines, sizes.
- 2026-12-11: critic cycle 2: R-AG-08 testable acceptance (N-001), Google in R-OWN-05, R-TRD-02 covers autonomous path and fly.toml (N-003), consent down migration (N-004).
- 2026-12-12: grilling session decisions: R-OWN-06, R-D1-01, R-CR-05 withdrawn (D9), R-CR-07..11, R-TRD-07..12, R-TRD-04 superseded, R-DOG-04 full Android parity, R-PLD-06 (NC-08).
