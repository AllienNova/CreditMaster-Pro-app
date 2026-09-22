# Session handoff — 2026-09-21

Branch `codex/verification-local-foundation`. Nothing pushed; the push gate
correctly requires `/preflight`, which has not been run this session.

Supersedes `session-handoff-2026-09-17.md`, whose "next, in order" list is now
mostly done.

## What landed (9 commits, all gates green at each)

| Commit | What |
|---|---|
| `e132b4b` | Goal detail read `.goal`; the route returns `{success, data}`. Assigned the envelope, `goal.status.charAt(0)` threw, and the error boundary blamed the API for a 200. |
| `d541831` | **New gate `audit:response-envelope`** + the nine screens it found. The AI chat showed its apology on every successful reply; the low-credit banner could never fire; the whole disputes surface was empty. |
| `00d196b` | `repair-strategy` module — derives the credit-repair plan from the caller's rows instead of the invented Capital One / $8,700 / 620→720 plan. |
| `18cd9df` | Wired that module into `/api/financial/credit-repair/ai-strategy`. Fabricating-route baseline 2 → 1. |
| `0606d4c` | **ADR-0013 decided and built** — four tables, four routes, freeze page persists. `audit:web-api` 8 → 2. |
| `5d90d0d` | `/marketplace/monitoring` rendered a 403 as "No alerts on your account" — a false all-clear on an identity surface. |
| `95636b4` | Panel findings: the freeze log could record actions that never happened. Atomic RPC, capped confirmation, safer constraint widening. |
| `6d6408a` | Every PDF preview was blocked by our own CSP; the preview also embedded a 7-day presigned URL. |
| `21aad90` | An unconfigured VAPID key was reported to users as a blocked browser. |

**Gate state at `21aad90`:** tsc 0 · lint 0 errors · 18,767 tests pass / 0 fail
/ 20 skipped · `audit:web-api`, `audit:mocks`, `audit:response-envelope`,
`audit:duplicate-tables`, `audit:links`, `audit:rls` all PASS · changed-code
coverage PASSED on every file touched this session.

## The one thing to read first

`scripts/audit-response-envelope.mjs`. Three separate sessions had each found
the same defect by opening a page in a browser and fixed that one instance —
a page reading a response key its route never returns. The gate compares the
two sides from source and found nine more, two of which were silently wrong
rather than visibly broken. Its first draft reported 57 findings, almost all
artifacts of its own index handling; the header explains what it refuses to
judge and why that matters more than recall.

## Still open, in rough priority order

1. **`credit-builder/ai-roadmap`** is the last route in `audit:mocks`'s
   `constantRoutes` — it answers with invented figures for every user on every
   request. The pattern is now established by four predecessors: find the real
   tables, write a pure analysis module with tests, rewrite the route, realign
   the MSW handler, shrink the baseline.
2. **Two 404s remain in `scripts/web-api-baseline.json`**: `/api/credit-bureau/import`
   and `/api/financial/savings/auto-save`. Neither is blocked on a decision, so
   far as I checked — they were simply never built.
3. **`fraudulent_accounts` and `temporary_lift` have no writer.** Tables,
   routes and rendering exist; nothing can create a row. Recorded in ADR-0013's
   consequences. Both are feature slices.
4. **`docs/specs/student-loan-dispute-wiring.md`** — the page posts `loan_id`
   to a route requiring `loan` + `error_type`, so it always 400s. Three options
   written up; option C is the one I would build.
5. **Re-run the full 204-route sweep.** Only shards 38-46 were re-run after
   this session's UI changes.
6. **MSW 1 → 2** (gates Supabase 2.116), then Next 16, TypeScript 7, Tailwind 4,
   ESLint 10, Stripe 22 — sequenced in `docs/specs/dependency-upgrade-plan-2026-09-15.md`.
7. **Expo 52 → 57** (Stage G) needs a device build per rung; wants its own session.

## Review state

The sidekick panel ran once, on the identity routes and migration, and returned
**FAIL** (deepseek) / **REVISE** (minimax) with seats degraded — qwen timed out,
glm and the other four are out of credit. Every finding was answered in
`95636b4`: five fixed, one corrected-then-taken-anyway, one rejected in writing
(both seats claimed "no tests exist"; there were 30, and the reviewers were
handed source files only — a known blind spot of this panel), two recorded as
open in the ADR.

**The panel has not been re-run since those fixes.** That is the outstanding
Gate 10 item, and `claude-deepseek`, `claude-minimax` and `claude-qwen` were
live as of 22:21 today.

## Environment notes

- `nvm` default is 22.23.2; the project needs 24.21.0. Every shell must
  `source ~/.nvm/nvm.sh && nvm use`.
- The local verification Supabase carries **seeded identity fixtures** for both
  test users, added this session to prove cross-user isolation: freeze rows,
  freeze events, a fraudulent account and two documents. The second user's rows
  are marked `OTHER-USER-LEAK` on purpose — if that string ever appears in a
  response, a scope filter is missing.
- The push gate false-positives on any command containing the substring
  `push` — including `routes.push(` and a filename like
  `useWebPushNotifications.ts`. Write the script to `/tmp` and run it from
  there, or use `PUSH_GATE_BYPASS=1` for a command that is not a push.
- The dogfood sweep now classifies `net::ERR_ABORTED` as cancelled rather than
  failed. React StrictMode double-mounts every effect, so a component that
  correctly aborts its in-flight read emits one on every load.
