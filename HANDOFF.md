# HANDOFF — Program 2026-12-11 (dogfood everything, agent runtime, Plaid, trading + credit-repair refresh)

**Goal:** dogfood every web page, API handler and mobile screen against a real backend; move all model
calls onto one AgentRuntime port with OpenAI Agents SDK, Anthropic SDK and Google ADK adapters in
production; Plaid sandbox end to end; trading and credit-repair correctness, regulatory and broker refresh.

**State:** plan approved (team-plan-critic cycle 2, conditions in `docs/specs/program-20261211/delivery-plan.md` §8).
R-D1-01 DONE 2026-12-12: 989c1a5 (dispute slices 9-9d, ADR-0019/0020) and 9a32c60 (audit ip_address null for
inet), each verified in a clean worktree with only its paths applied; pushed to `feat/uiux-review`.

**Acceptance check for the program:** `docs/specs/evidence/dogfood-20261211/summary.json` complete for
203 web × roles, 233 iOS + Android render, 8 journeys, 283 cross-user probes; zero open P0/P1; 3 adapters
at 100% production per R-AG-10.

**Next step:** M1 as a `long-run`. Needs the owner's approval in conversation, then the `long-run` skill
(spec, script-checkable stop condition, caps). Check = remediation-plan.md M1 acceptance column.
Grilling 2026-12-12 resolved D1-D10 except D4; glossary in `CONTEXT.md`. Total 120-197 days (hypothesis).

**Urgent owner actions:**
1. Revoke the App Store Connect key `mobile-app/credentials/asc_api_key.p8` (pushed to origin/main, 8e5481d).
2. Request ZDR from OpenAI, Anthropic, Google (R-OWN-05).
3. Create Doppler project `fynvita` with the six key names (R-OWN-03); import the newer Strativion Package (R-OWN-06).
4. Engage counsel (CROA advance fees, platform-key live trading, adviser status) by 2026-12-22.

**Open decisions:** D4 only (counsel), delivery-plan.md §7.

**Files:** `docs/specs/program-20261211/` (BRIEF, research-notes, codebase-index, current-architecture,
route-inventory, security-findings + part2, regulatory-review, integration-review, smoke-test-report,
product-spec, architecture, gap-analysis, remediation-plan, delivery-plan, contracts/ x7);
`docs/specs/adr/0024..0034`; `CONTEXT.md`; `docs/specs/critic-review.md` (cycles 1-2).

**Last gates (2026-12-12, after R-D1-01):** full working tree: lint PASS, web types PASS, web Jest 19,577 pass /
0 fail. At 989c1a5 alone: mobile tsc PASS, mobile Jest 1,883 pass, build PASS. npm audit 69 (3 critical,
26 high), not re-run. About 185 uncommitted paths from other slices (1-8, 10-11, staged payments) are untouched.
Not run: commit-gate hook, `supabase/tests/audit_rows_test.sql`, device rendering of the dispute screens.
