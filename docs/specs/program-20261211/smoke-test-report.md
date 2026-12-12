# Smoke test report — 2026-12-11

Baseline measured on working tree as-is. No files modified, staged, stashed or reverted.

- `git rev-parse HEAD`: `cb7af5fb0bdd2d511332ec9b7ed4647807b68fb1`
- `git status --short | wc -l`: `290`
- Logs: `/private/tmp/claude-502/smoke-20261211/*.log`

## Results

| Gate | Command | Exit | Duration | Result summary | First error |
|---|---|---|---|---|---|
| Lint (web) | `npm run lint` | 0 | 19s | PASS — 0 errors, warnings only (`no-math-random-in-prod`, `no-explicit-any`, `no-raw-number-on-money-fields`) | none (warnings only) |
| Types (web) | `npm run type-check` | 1 | 6s | FAIL — 24 `error TS...` across 6 test files | `src/app/api/credit-repair/__tests__/integration.test.ts(76,30): error TS2305: Module '"../disputes/route"' has no exported member 'POST'.` |
| Types (mobile) | `cd mobile-app && npx tsc --noEmit` | 0 | 10s | PASS — 0 errors | none |
| Tests (web) | `npm test -- --silent` | 1 | 27s | FAIL — Test Suites: 6 failed, 2 skipped, 983 passed, 989 of 991 total. Tests: 20 failed, 20 skipped, 19575 passed, 19615 total. Failing suites: `src/lib/__tests__/ai-orchestrator.test.ts`, `src/app/api/credit-repair/__tests__/integration.test.ts`, `src/lib/credit-repair/db/__tests__/disputes-db-service.test.ts`, `src/app/api/admin/__tests__/audit-and-logs.test.ts`, `src/app/api/credit-repair/__tests__/performance.test.ts`, `src/lib/credit-repair/__tests__/dispute-service.test.ts` | `AIOrchestrator › generateDispute › should call router.getModel with DISPUTE_GENERATION — TypeError: orchestrator.generateDispute is not a function` |
| Tests (mobile) | `cd mobile-app && npm test -- --silent` | 1 | 16s | FAIL (coverage gate only) — Test Suites: 159 passed, 159 total. Tests: 2101 passed, 2101 total. All tests green; exit 1 is solely the Jest global coverage threshold: statements 46.85% (<80%), branches 42.71% (<60%), lines 47.39% (<80%), functions 44.26% (<60%) | `Jest: "global" coverage threshold for statements (80%) not met: 46.85%` |
| Build (web) | `npm run build` | 0 | 73s | PASS — `next build` completed, static/dynamic route manifest emitted, no build errors | none |
| Security audit | `npm audit --audit-level=high` | 1 | 5s | FAIL (by design of `--audit-level=high`) — 69 vulnerabilities: 5 low, 35 moderate, 26 high, 3 critical | `ws 8.0.0 - 8.22.2` (high, memory exhaustion/disclosure); `zod <4.6.6` (high) |

## Comparison against `.claude/last-verification.json`

Last recorded verdict: `PASS` (timestamp 1792774492, git_hash `95dff5282d801b3939365103f7c34001` — a 33-char hash, not a real git SHA, so it cannot be diffed against current HEAD `cb7af5f...` directly). That record claimed: web tests "2 skipped, 969 passed, 969 of 971 total / 20 skipped, 18913 passed, 18933 total", build PASS, lint=0, types=0.

Current tree vs. that record:
- **Lint**: unchanged, still 0 errors. Consistent with last record.
- **Types (web)**: REGRESSED. Last record claims `types=0`; current run has 24 `error TS` across 6 test files referencing methods/exports (`DisputeService.generateDisputeLetter`, `createDispute`, `disputes/route.POST`, `AIOrchestrator.generateDispute`, `DisputeGenerationInput`) that do not exist on the current implementations. This points to test files written against an API shape the source no longer has — consistent with another session's in-flight, uncommitted refactor of the dispute/credit-repair service layer (per the task brief: "working tree has another session's uncommitted changes... payments, credits, mobile dispute screens").
- **Tests (web)**: REGRESSED from the recorded 969/971 suites passing. Current run has 6 failing suites, all tied to the same dispute-service/orchestrator API mismatch as the type errors above (not independent new failures). Passed-test count is higher in absolute terms (19575 vs 18913) because the tree has grown, not because more was fixed.
- **Build**: still PASS, matches last record.
- **Mobile**: not present as a distinct gate in the last-verification record ("not affected (no mobile-app files staged)"); current run shows mobile types and all mobile tests passing, but mobile coverage thresholds are far below gate (46-47% vs 80%/60% floors) — this is a pre-existing gap called out in `CLAUDE.md` ("Mobile test coverage 0%... High... tracked as TASK-MOB-01"), now measured at ~45-47%, not 0%, but still well under threshold.
- **Security audit**: not tracked in `.claude/last-verification.json` at all; current state is 69 vulnerabilities (3 critical, 26 high), matching the STATUS BANNER in root `CLAUDE.md` ("npm audit (32 vulns, 1 critical)" — stale; actual count today is higher, 69/3, not 32/1, so that banner line itself is now stale against runtime reality).

## Verdicts

- Lint: **PASS**
- Types (web): **FAIL** — 24 compile errors, pre-existing in-flight work from another session, not caused by this measurement run
- Types (mobile): **PASS**
- Tests (web): **FAIL** — 20 failing tests / 6 failing suites, same root cause as types (web)
- Tests (mobile): **FAIL** — coverage gate only; all 2101 tests pass, coverage (~45-47%) below the 80%/60% thresholds configured in mobile Jest config
- Build: **PASS**
- Security audit (`--audit-level=high`): **FAIL** — 3 critical + 26 high vulnerabilities present
- E2E (Playwright/Cypress): **SKIP** — not run this pass; out of the command set actually executed, not attempted, so not characterized here (no claim of pass or fail)

No commands exceeded the 20-minute TIMEOUT budget; longest was build at 73s.
