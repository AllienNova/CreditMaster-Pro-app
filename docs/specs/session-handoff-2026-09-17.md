# Session handoff — 2026-09-17

Branch `codex/verification-local-foundation`. Nothing has been pushed; the push
gate correctly requires `/preflight`, which has not been run.

## What landed (5 commits, all gates green at each)

| Commit | What |
|---|---|
| `eeaa3f6` | `/api/financial/goals/optimizations` de-fabricated — read nothing, promised an 85% chance of achieving goals nobody had created. |
| `4860601` | `audit:idor` was red on 6 queries; two were real holes letting any caller rewrite any adviser's row including `status: "verified"`. Gate now exits 0 with no baseline entry added. |
| `d01825b` | 21 elements painting white text on opaque white, including both landing-page CTAs and the pricing CTA. New `no-invisible-on-white` lint rule at error. |
| `71f5ad6` | `/api/financial/bills/optimizations` de-fabricated — told every user to quote "competitor pricing from Spectrum ($59.99/mo)" at 85% success. |
| `8fce7a2` | `subscriptions` is two tables under one name; 17 tables declared twice across migrations. New `audit:duplicate-tables` gate. |

**Gate state at `8fce7a2`:** tsc 0 · lint 0 errors · 18,610 tests pass / 0 fail
/ 20 skipped · `audit:mocks` PASSED (fabricating-route baseline 4 → 2) ·
`audit:idor` 0 · `audit:duplicate-tables` PASSED · changed-code coverage above
85% on every file touched.

## Stopped mid-task

The **web visual sweep had not been run**. `scripts/dogfood-sweep-sharded.sh`
is committed but **never executed** — the pilot run was interrupted. It is
unverified code; pilot it on a small shard before trusting a full run:

```bash
source ~/.nvm/nvm.sh && nvm use
MAX_SKIP=3 bash scripts/dogfood-sweep-sharded.sh 3 /tmp/dogfood-pilot
```

This matters because `d01825b` changed 21 UI elements on the landing, pricing,
dashboard, trading and tax screens and **none of them has been rendered and
looked at**. The change is a restoration of values recovered from `b908b9c^`,
and 87 component tests pass, but that is not the same as having seen it.

Prerequisites for the sweep: local Supabase up (API `127.0.0.1:54421`, db
`54422`); the runtime starts `next dev` on `3100` itself. Do not edit tracked
source while a sweep runs — the runtime snapshots the tree and kills itself on
any change. `docs/`, `.claude/` and `dogfood-report.json` are excluded.

## Next, in order

1. **Pilot then run the sharded visual sweep.** Fix whatever it reports.
2. **Two fabricating routes remain** (`audit:mocks` baseline):
   `credit-builder/ai-roadmap` and `credit-repair/ai-strategy`. The second is
   the higher harm — it invents dispute strategy, which is FCRA-adjacent. The
   pattern is established by the last three: find the real tables, write a
   pure analysis module with tests, rewrite the route to read them, rewrite
   the component, realign the MSW handler, shrink the baseline.
3. **`docs/specs/expert-marketplace-wiring.md`** — the expert service is built
   and unwired; one route reaches one method. 14 acceptance criteria written
   from an external review, including several that become live security holes
   the moment a route is added. Read it before wiring anything there.
4. **`docs/specs/subscriptions-table-collision.md`** — consumer subscriptions
   cannot be inserted at all. Recommendation is to fold into `recurring_bills`.
5. **MSW 1 → 2** (gates Supabase 2.116), then Next 16, TypeScript 7, Tailwind 4,
   ESLint 10, Stripe 22 — sequenced in `docs/specs/dependency-upgrade-plan-2026-09-15.md`.
6. **Expo 52 → 57** (Stage G) needs a device build per rung; wants its own session.

## Blocked, not forgotten

- **Codex review (gate 2 of the chain) is unavailable** — the account is out of
  credits until 2026-09-19 04:16. Verified by running it, not assumed.
- **The sidekick panel is degraded.** Of 7 seats, 5 are blocked on billing;
  `claude-qwen` and `claude-minimax` are live, and qwen timed out on all three
  reviews this session. So every Gate 10 review this session was one live seat,
  not two. That is below rule 20's floor and is a condition on shipping, not on
  committing.
- `audit:idor` exits 0 but 54 findings remain baselined as tracked debt.

## Environment notes

- `nvm` default is 22.23.2; the project needs 24.21.0. Every shell must
  `source ~/.nvm/nvm.sh && nvm use` or the gates run on the wrong runtime.
- The push gate false-positives on any command containing the literal substring
  `push` — including `observations.push(` and `git stash push`. Use the Edit
  tool or rephrase.
- ESLint's cache can hide a newly added rule on a repo-wide `npm run lint`.
  Verify a new rule by linting one file directly.
