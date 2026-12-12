# Team-Plan Critic Review: Program 2026-12-11 (hybrid)

**Artifacts reviewed:** program-20261211/BRIEF.md, product-spec.md, architecture.md, delivery-plan.md, gap-analysis.md, remediation-plan.md, smoke-test-report.md, research-notes.md, regulatory-review.md, security-findings.md, security-findings-part2.md (sections 1-60, 165-195), integration-review.md (sections 1-2, 8-12), route-inventory.md (sections 1.1, 1.5, 4), contracts/*.yaml (headers + keyword scan), adr/0024..0030.
**Code verification commands run (read-only):** sed on orders/route.ts:360-384, autonomous-executor.ts:50-56,374-386, standalone-server.ts:84-90, credit-bureau-service.ts:608-615, pctt-trading-service.ts:169,381-403,458-466, terms/page.tsx:209-215, feature_flags.sql:15, middleware.ts:250-262, model-router.ts:63-70, trading/index.ts:68-71, ci.yml:120-152, credit-costs.ts:3-8; grep for plaid webhook URL, onboarding/complete callers, forbidden image models; git ls-files mobile-app/credentials; find counts of pages/route files/handlers/mobile screens.
**Date:** 2026-12-11. Profile: CRITICAL.

## Steelman
The evidence base is unusually honest: smoke report has real commands, exit codes and durations; regulatory review labels itself "not legal advice", marks every unfetched source, and routes every legal conclusion to counsel. Every spot-checked citation matched source (all 12 checked). Containment-before-counsel for trading and credit repair, a port that keeps side effects in deterministic services, and owner decisions D1..D7 each carrying a default and a deadline are structurally right.

## Dimension scorecard

| # | Dimension | Result | Evidence |
|---|---|---|---|
| 1 | Requirement coverage | WARN | FR-001..016 each map to an R- task; but FR-007 "trace to the internal sink" has no task building a sink, NFR-003 ZDR request has no task, regulatory P1s CR-15/CR-12/AG-02 absent from gap register |
| 2 | Dependency integrity | FAIL | plaid 41->52 (ADR-0030 step 5) is buried in R-AG-02 (M3) after R-PLD-01..05 and R-PLD-02 wrapper are built on 41 in M1/M2 |
| 3 | Hidden assumptions | WARN | Assumes ADK fits Vercel (research-notes:107 "Low"); assumes mobile Release sim build feasible (RI 4.6 "unverified") with no risk row |
| 4 | Vague language | WARN | "internal sink" (FR-007), "Est —" on R-OWN-04, R-DOG-07 "L (unknown)", "Counsel + 2027-01-31" |
| 5 | Estimate sanity | FAIL | M1 tasks sum 7-12 d vs stated 4-6; M2 tasks sum ~19-31 d vs 10-13; R-AG-07 = L (3-5 d) to migrate 20+ agents with eval sets |
| 6 | Critical path | FAIL | Path omits R-OWN-03 Doppler (blocks Plaid journey + models.list), all of M4 (R-DOG-08 runs on post-M4 tree), and unbounded R-DOG-07 |
| 7 | Risk completeness | WARN | No risk rows for ADR-0029 (medium) Plaid 52 migration, ADR-0030 (medium), mobile Release-build blocker, ADK container fallback cost |
| 8 | ADR rigor | WARN | All 7 have Status/Date/Confidence/Alternatives/Consequences/Revisit triggers; ADR-0025 cites nonexistent task "R-SEC-00" and ignores ADK env name GOOGLE_GENAI_API_KEY (research-notes:45) |
| 9 | Contract completeness | FAIL | 0/6 contracts have owner or versioning policy; no inbound rate limit in trading-orders, credit-bureau, payments-stripe, market-data; no contract for model vendors/AIML or the AgentRuntime port; none linted |
| 10 | Smoke test reality | PASS | Commands, exit codes, durations, HEAD cb7af5f recorded; E2E explicitly SKIP. Not re-run by critic |
| 11 | Security baseline | FAIL | Tax SSN images move to Gemini unredacted with Gemini retention "unverified" (architecture.md:53, research-notes:92) |
| 12 | Rollback feasibility | WARN | Only agent_sessions copy-migration has rollback; trading_halted, consent table, transactions_cursor, FND-001 flip have none stated; no per-milestone rollback |
| 13 | Operational readiness | FAIL | Observability is console-only (integration-review section 2); plan adds no alerting on kill switch, no SLO/SLI, no runbook, no dashboard |
| 14 | Out-of-scope discipline | WARN | CROA posture out of scope, yet FR-014 requires P0 G-007 closed; only path is owner acceptance, not named |
| 15 | Open question hygiene | PASS | D1..D7 all have default + deadline; D3/D4 counsel-dependent (acceptable) |
| 16 | Reality vs codebase | PASS | 203 pages / 362 route files / 578 handlers / 233 mobile screens / 32 layouts recounted and match; G-003, G-004, G-005, G-008, G-012, G-027, G-037, G-001 citations verified |

**Tally:** P0=2 · P1=9 · P2=9 · WARN=8 · PASS=3 (FAIL=6 dimensions)

## Findings

### P0
- **F-001** Tax-extraction "fix" still ships SSN images to a model vendor unredacted.
  - Location: architecture.md:53, remediation-plan.md R-AG-08, product-spec.md FR-007.
  - What's wrong: G-036 (SSNs to OpenAI unredacted) is "fixed" by moving to ADK/Gemini and redacting "before storage". Input is still unredacted; Gemini/ADK retention is "unverified" (research-notes:87,92). Contradicts FR-007 ("apply PII redaction when sending input").
  - Fix: R-AG-08 acceptance must require one of (a) on-device/local OCR + regex redaction before any vendor call, or (b) a vendor with written ZDR/DPA confirmed before the switch; add FR-007 exception text only with owner sign-off; keep the feature flagged off until then.
- **F-002** Live-trading containment is one DB flag away from reopening the P0, and the per-trade fee has no task.
  - Location: ADR-0026:19,50; R-TRD-02; contracts/trading-orders.yaml:9-10; src/app/api/trading/orders/route.ts:365-379 (verified: platform ALPACA_API_KEY, paperTrading:false); src/lib/credits/credit-costs.ts:5 (trade_execution: 2, verified deducted in orders route).
  - What's wrong: R-TRD-02 only gates the platform-key path with `trading_live_orders`; the contract specifies a different control (env LIVE_TRADING_ENABLED AND per-user credential). Flipping the flag re-enables omnibus trading (TR-01). TR-02 fix ("remove per-trade charges", regulatory-review:88) is folded into G-005 but no task removes it.
  - Fix: R-TRD-02 must refuse any live order lacking a per-user broker credential (delete the platform-key branch), reconcile flag name across ADR-0026/contract/architecture, add a block-proof test; add R-TRD-06 removing `trade_execution` credit charge or record D3 owner acceptance.

### P1
- **F-003** Plaid upgrade sequenced after the Plaid work it invalidates; critical path wrong. Fix: make "plaid 52 upgrade" its own M1/M2-start task before R-PLD-01..05 (R-PLD-02 wrapper must target 52's error shape); add R-OWN-03, M1 longest task, M4 and R-DOG-07 to the critical path.
- **F-004** Estimates do not sum. Fix: re-total from task sizes (M1 7-12 d, M2 19-31 d); split R-AG-07 per agent family (trading x8, chat, letters, tax, consensus, one-shot x10+) each M with eval set; timebox R-DOG-07 with an owner reprioritization checkpoint.
- **F-005** Contracts lack owner, versioning policy, inbound rate limits; model-vendor/AIML and AgentRuntime port have no contract. Fix: add x-owner, versioning/deprecation section and 429 responses to all six; write the port's TS interface + a vendor-call contract (timeouts, retries, ZDR, logging) before R-AG-04; run Redocly lint (condition already noted in gap-analysis).
- **F-006** Dogfood does not cover "every screen... visually inspect... make it work". FR-002 mobile is render + no red-box only, interaction for "a declared subset" (RI 4.6), iOS only; pass rule checks screenshots are "non-blank", no visual review step; roles omit standard/family/super_admin tiers; journey 8 (cross-user probes over 283 mutating handlers) sized 0.5 d and references undefined "M1b"; prod-build provenance-guard change has no task. Fix: FR-002 adds one asserted interaction per screen and an accessibility-tree check; add a visual-review step (human or model-assisted, recorded verdict per screenshot); add tier fixtures; size journey 8 separately; add the provenance-guard task or accept dev-runtime sharding explicitly; state Android as out of scope or add it.
- **F-007** "All three frameworks in production" is planned only to staging. product-spec section 5 "3/3 adapters serving production traffic in staging"; M3 exit "3 adapters in staging"; no production rollout, canary, per-adapter kill switch or rollback; ADK container fallback unplanned. Fix: add M3b production rollout task (owner-approved deploy, per-agent flag to revert adapter, error-rate threshold) and an ADK-on-Fly.io contingency with cost.
- **F-008** FR-016 acceptance greps `src/` only; violations live elsewhere. Verified: scripts/assets/lib/models.ts:29-31 and spec.ts:11 use `imagen-4.0-ultra-generate-001`; src/lib/model-router.ts:167 `imagen-4.0-ultra`. Rule 03 scopes scripts/assets/*. Fix: grep src, scripts, mobile-app for flux|stable.?diffusion|imagen|dall-?e|midjourney = 0 (tests included).
- **F-009** No observability for a CRITICAL money/trading system. FR-007 sink undefined; no alert when the kill switch fires or fails; no SLO. Fix: task to stand up an error tracker + structured log sink (Sentry or OTel), alert on kill-switch events and halt-write failures, per-vendor error/latency metrics; define SLO for orders, Plaid sync, chat.
- **F-010** Regulatory P1s dropped from the register, violating FR-014. CR-15 (mobile CROA disclosures missing), CR-12 (written-instructions capture per pull; only partly in G-008), AG-02. Fix: add G-rows and tasks (mobile disclosure layout port is S).
- **F-011** CROA advance-fee billing has no containment before beta. stripe-service.ts:156,172 still sell dispute quotas; only R-CR-02 "depends on D4" (2027-01-31). Fix: M1 task hiding dispute-quota plans/credit packs for dispute letters (template mode is free), or written owner acceptance that the beta takes no paid dispute users.

### P2
- ADR-0025 references "R-SEC-00" (should be R-OWN-03) and does not map GEMINI_API_KEY to ADK's GOOGLE_GENAI_API_KEY.
- Add risk rows for ADR-0029/0030 medium confidence, mobile Release-build blocker, ADK hosting.
- SEC-009 (.env.production.example key-named values) left in P2 batch; verify in M1 inside R-SEC-01 (a real service-role key is P0).
- Email verification rated P1 in RI 1.5, P2 in gap-analysis without reason; restore or justify.
- R-SEC-03 covers 2 of ~9 not-reviewed items (gitleaks history scan, account numbers in logs, trading agents/*, Plaid income/investments routes); expand or list as accepted gaps.
- Rollback paths for trading_halted, consent table, transactions_cursor migrations and the FND-001 flip.
- NFR-003 ZDR requests need an owner task with deadline.
- R-OWN-04 counsel engagement has no deadline; D3/D4 deadlines depend on it.
- Web onboarding: no redirect for un-onboarded users on login (RI 1.5) and onboarding/connect calls a bureau pull that FR-013 will deny; define expected behavior in R-DOG-02.

## Things the plan does not address
- Alerting/on-call for kill switch and halt-write failure (F-009).
- Data retention for agent_runs output jsonb (financial data) and its GDPR erasure coverage.
- Key rotation cadence for BANK_TOKEN_ENCRYPTION_KEY and model keys.

## ADR-by-ADR review
| ADR | Missing fields | Confidence calibration | Revisit triggers | Verdict |
|---|---|---|---|---|
| 0024 | none | medium, fair | yes | PASS (production rollout missing, F-007) |
| 0025 | none | high is overstated: OpenAI/Gemini ids unverified, ADK env name | yes | WARN |
| 0026 | none | split high/low, fair | yes | WARN (F-002 mechanism) |
| 0027 | none | fair | yes | PASS |
| 0028 | none | fair | yes | WARN (mobile standard weaker, F-006) |
| 0029 | none | medium, fair | yes | WARN (sequencing F-003) |
| 0030 | none | medium | yes | WARN (plaid step order vs M2) |

## Contract-by-contract review
| Contract | Auth | Idempotency | Rate limit | Error model | Versioning | Observability | PII | Owner | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| plaid | Y | Y | Y | Y | N | logs only | Y | N | FAIL |
| trading-orders | Y | Y | upstream only | Y | N | logs only | Y | N | FAIL |
| market-data | Y | n/a | upstream only | Y | N | logs only | Y | N | FAIL |
| credit-bureau | Y | Y | N | Y | N | logs only | Y | N | FAIL |
| ai-chat | Y | X-Request-Id | Y | Y | N | logs only | Y | N | FAIL |
| payments-stripe | Y | Y | N | Y | N | logs only | Y | N | FAIL |
| model vendors / AIML / AgentRuntime | missing | | | | | | | | FAIL |

## Verdict
**REVISE REQUIRED.** 2 P0 (SSN images to an unverified vendor; live-trading containment reversible by one flag plus untracked per-trade fee) and 9 P1 (sequencing/critical path, estimates, contracts, dogfood coverage, production rollout, FR-016 scope, observability, dropped regulatory rows, CROA billing containment).

## Required next actions
1. Fix F-001 and F-002 in R-AG-08 / R-TRD-02 acceptance and ADR-0026.
2. Move plaid 52 upgrade ahead of R-PLD-*; redraw critical path; re-total estimates.
3. Add owner/versioning/rate-limit to contracts and write the port + vendor contract.
4. Strengthen FR-002 and add visual review; add M3b production rollout.
5. Add observability task; restore CR-15/CR-12/AG-02; add CROA billing containment or owner acceptance.
6. Before finalizing (CRITICAL profile), run one cross-model review (Codex or Gemini) on the revised plan.

## Not checked
Smoke gates not re-run; current-architecture.md, codebase-index.md and most of route-inventory section 3, integration-review sections 3-7, security-findings-part2 SEC-015..022 bodies not read; contracts not linted or $ref-resolved; SEC-009 values not inspected; Plaid 52 changelog not read; no cross-model review invoked.

## Risks accepted (3-round cap)
None; single round.

## Cycle 2 (2026-12-11)

**Reviewed:** program-20261211/{remediation-plan, delivery-plan, product-spec, architecture, gap-analysis}.md, contracts/*.yaml, contracts/agent-runtime.md, ADR-0025/0026 (targeted greps).
**Commands run:** `yaml.safe_load` on all six contracts (exit 0 each) plus per-operation 429/security walk; R-id cross-reference (comm of referenced vs defined ids); `grep -rln ALPACA_API_KEY src`; `grep paperTrading: false src`; size re-sum by hand from remediation-plan tables.

### Per-finding status
| Finding | Status | Evidence |
|---|---|---|
| F-001 | PARTIAL | R-AG-00 (M1, flag off, vendor-client spy) and R-AG-08 acceptance are real. Contradictions remain: architecture.md:73 still says "tax images redacted after extraction"; agent-runtime.md:73 says SSN images "never sent" while R-AG-08/FR-007 allow option (b) (ZDR/DPA vendor); the extraction vendor is Gemini (architecture.md:56) but R-OWN-05 requests ZDR only from OpenAI and Anthropic and merely "records" Google terms; a regex spy on "SSN pattern" cannot see an SSN inside image bytes. See N-001. |
| F-002 | FIXED | R-TRD-02 deletes `orders/route.ts:364-379`, per-user credential AND `trading_live_orders`, block-proof spies `ALPACA_API_KEY`; R-TRD-06 removes `trade_execution`; flag name consistent in ADR-0026:19,50, trading-orders.yaml:12-13, architecture.md:40, FR-011. Only `paperTrading: false` in src is orders/route.ts:380. |
| F-003 | FIXED | R-PLD-00 heads M2; sequencing rule 3; R-PLD-02 split into 02a (version-independent, M1) and 02b (52 shape); critical path includes R-OWN-03, R-DEP-01/R-OBS-01, R-PLD-00, R-DOG-07, M4. |
| F-004 | PARTIAL | M1 9.5-15.5, M3 19.5-34.5, M4 9-17 re-sum correctly. M2 low end is wrong: 6x0.5 + 3x1 + 7x3 + 10 = 37, not 27 (delivery-plan §1); total low end is therefore 87, not 77. R-AG-07 split a..e (FIXED). R-AG-10's 7-day production soak per family is calendar time absent from the totals. |
| F-005 | FIXED | All six YAML parse; x-owner, x-versioning, x-inbound-rate-limit in `info`; 429 on 28/28 operations; webhooks `security: []` (signature-verified). agent-runtime.md has auth, retry (max 2), PII, retention, observability, versioning. Redocly lint not run. |
| F-006 | FIXED | FR-001 roles + visual verdict; FR-002 interaction + a11y label + Android render (D8); R-DOG-09 journey 8 sized L. Provenance-guard task not checked. |
| F-007 | FIXED | R-AG-10: per-agent flag, 10/50/100% canary, owner-approved deploys, auto-revert >2% errors or p95 >2x; R-AG-01 costs Cloud Run fallback; M3 exit is production. |
| F-008 | FIXED | R-AG-09 and FR-016 grep src, scripts, mobile-app, tests included. |
| F-009 | FIXED | R-OBS-01 in M1; FR-020; SLOs delivery-plan §6 with D10. |
| F-010 | FIXED | G-039..G-044 present; R-CR-06 (mobile CROA, per-letter send), R-CR-01 (written instruction per pull). |
| F-011 | FIXED | R-CR-05 in M1; D9 default "No" by 2026-12-18. |
| P2s | 8 of 9 FIXED | ADR-0025 R-SEC-00 gone, GOOGLE_GENAI mapping explicit (ADR-0025:41); risk rows added; SEC-009 in R-SEC-01; email verification P1 (G-042, FR-021); R-SEC-03 expanded; R-OWN-04/05 deadlines; R-DOG-02 onboarding behavior. PARTIAL: R-CR-01 consent table has no stated down migration (R-TRD-01 and R-PLD-04 do). |

Coverage: every MUST FR (001-016, 020, 021) maps to a task. D1-D10 each have a default and deadline. Only dangling id: `R-AG-07` in product-spec.md:58 (NFR-002), stale after the split.

### New findings
- **N-001 (P1)** R-AG-08 acceptance is untestable and its docs disagree. Fix: pick one wording across FR-007, architecture.md:56/73, agent-runtime.md:73; acceptance for option (a) = spy asserts no image part in any vendor payload (only redacted OCR text); option (b) requires a written Google/Gemini DPA/ZDR, so add Google to R-OWN-05. M1 R-AG-00 keeps this contained, so it blocks R-AG-08 start, not M1.
- **N-002 (P2)** M2 and total low-end arithmetic (37 and 87).
- **N-003 (P2)** `src/lib/trading/autonomous/deploy/fly.toml:45` and README:73 provision a platform `ALPACA_API_KEY` "for broker execution"; R-TRD-02's block-proof covers only the orders route, while FR-011 says "no code path". Extend the block-proof to the autonomous executor or show it is paper-only.
- **N-004 (P2)** NFR-002 cites R-AG-07; consent-table down migration missing.

### Verdict
**APPROVE WITH CONDITIONS.** 0 P0, 1 P1 (N-001), 3 new P2. Conditions: fix N-001 before R-AG-08 starts; correct §1 totals; add N-003 to R-TRD-02 scope; CRITICAL profile still requires one cross-model review of the revised plan before finalizing (not invoked in this cycle).

## Revision History
- 2026-12-11: overwritten with the Program 2026-12-11 hybrid review. Prior content (2026-08-09 review) preserved at docs/specs/critic-review-pre-20261211.md.
- 2026-12-11: cycle 2 appended (APPROVE WITH CONDITIONS; F-001/F-004 partial, N-001 P1).
