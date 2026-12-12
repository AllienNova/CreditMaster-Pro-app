# HANDOFF — Program 2026-12-11 (dogfood everything, agent runtime, Plaid, trading + credit-repair refresh)

**Goal:** dogfood every web page, API handler and mobile screen against a real backend; move all model
calls onto one AgentRuntime port with OpenAI Agents SDK, Anthropic SDK and Google ADK adapters in
production; Plaid sandbox end to end; trading and credit-repair correctness, regulatory and broker refresh.

**State:** PLAN ONLY. Specs finalized by team-plan-critic: cycle 1 REVISE REQUIRED, cycle 2 APPROVE WITH
CONDITIONS (all conditions fixed or accepted in `docs/specs/program-20261211/delivery-plan.md` §8).
No source code changed.

**Acceptance check for the program:** `docs/specs/evidence/dogfood-20261211/summary.json` complete for
203 web × roles, 233 iOS + Android render, 8 journeys, 283 cross-user probes; zero open P0/P1; 3 adapters
at 100% production per R-AG-10.

**Next step:** R-D1-01, finish review-1792706547 slices 9c/9d (ADR-0019/0020) to spec; check = `npm run type-check`
exit 0 and the 6 failing suites green. Then M1 as a `long-run` with owner approval. Grilling 2026-12-12 resolved
D1-D10 except D4 (counsel); glossary in `CONTEXT.md`; ADR-0031..0034 accepted. Total 120-197 days (hypothesis).

**Urgent owner actions:**
1. Revoke the App Store Connect key `mobile-app/credentials/asc_api_key.p8` (pushed to origin/main, 8e5481d).
2. Request ZDR from OpenAI, Anthropic, Google (R-OWN-05).
3. Create Doppler project `fynvita` with the six key names (R-OWN-03); import the newer Strativion Package (R-OWN-06).
4. Engage counsel (CROA advance fees, platform-key live trading, adviser status) by 2026-12-22.

**Open decisions:** D1-D10, delivery-plan.md §7 (each has a default and deadline).

**Files:** `docs/specs/program-20261211/` (BRIEF, research-notes, codebase-index, current-architecture,
route-inventory, security-findings + part2, regulatory-review, integration-review, smoke-test-report,
product-spec, architecture, gap-analysis, remediation-plan, delivery-plan, contracts/ x7);
`docs/specs/adr/0024..0030`; `docs/specs/critic-review.md` (cycles 1-2).

**Last gates (2026-12-11, HEAD cb7af5f + 290 uncommitted paths):** lint PASS; web types FAIL 24; mobile types
PASS; web Jest 19,575 pass / 20 fail (6 suites, all other session's WIP); mobile Jest 2,101/2,101 pass,
coverage floor fail (47%); build PASS; npm audit 69 (3 critical, 26 high).
