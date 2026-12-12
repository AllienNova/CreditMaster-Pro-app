# ADR-0028 — A route is dogfooded only with four screenshots, axe, keyboard and one asserted interaction against a real backend

- **Status:** Proposed
- **Date:** 2026-12-11
- **Deciders:** engineering; owner (scope and time budget)
- **Confidence:** high on the standard; medium on effort estimates
- **Related:** ADR-0015 (verification program scope), `docs/launch/browser-review-gate.md`, `docs/specs/program-20261211/route-inventory.md` §2-§4

## Context

1. Surface counted 2026-12-11: 203 web pages, 578 API handlers on 362 route files (283 mutating), 233 mobile screens plus 32 layouts (route-inventory.md §1.1, commands in that file).
2. `scripts/dogfood-sweep.mjs` signs in and checks arrival at 1440 and overflow at 390/768/1440. It takes no screenshot, runs no axe or keyboard pass, never uses 1280, never clicks or fills, and logs only failed requests, so API coverage cannot be computed (route-inventory.md §2). The last full web run was 2026-09-15 (204 tested, 20 not ok).
3. `scripts/mobile-render-sweep.mjs` runs signed out against no backend and has no recorded result. The shard merge script the sharded driver references does not exist; `dogfood.sh` uses stale ports.
4. The project design rule requires 390/768/1280/1440, axe, keyboard and reduced motion before a UI change is complete (CLAUDE.md design rule).
5. Project memory: `next dev` grows about 123 MB per route, so shards stay at 34 routes; the login form resets on hydration; the verification runtime stops itself on a source change mid-run; isolated ports 54421/54422/3100.

## Decision

We will dogfood in a pinned worktree against local Supabase seeded from migrations and Plaid sandbox, and a route passes only with the evidence in route-inventory.md §4.2 and the pass rule in §4.3. Anything unmeasured is UNMEASURED and counts as a failure.

## Rationale

- Render-only sweeps let a broken form or a dead button pass; one declared, asserted interaction per route closes that.
- Recording every request (not only failures) makes API-handler coverage a number.
- A pinned worktree removes collisions with other sessions' uncommitted work (290 changed paths on 2026-12-11, smoke-test-report.md).

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| Re-run the existing sweep | Zero tooling work | Misses forms, a11y, 1280, mobile backend | Does not meet the design rule |
| Manual click-through by a person | Catches taste problems | 436+ screens, no evidence trail | Not repeatable |
| Visual regression baselines only | Cheap re-runs | Needs a known-good baseline that does not exist | Comes after this pass |

## Consequences

### Positive
- A per-route manifest (`scripts/dogfood/route-manifest.json`) that states the role, expected denial and primary interaction becomes the living inventory.

### Negative
- Machine time per 34-route shard rises from about 4 minutes to 15-25 (hypothesis).

### Neutral / follow-ups
- Passkey routes are expected to answer 404 while ADR-0023 holds; the MFA journey uses backup codes and TOTP only.
- Bureau submission and live-order routes are expected denials while ADR-0026 and ADR-0027 flags are off.

## Implementation notes

- Tooling fixes first (route-inventory.md §4.7): merge script, ports, full request log, screenshot and axe steps, keyboard walker, manifest loader.
- Evidence: manifest and summaries under `docs/specs/evidence/dogfood-20261211/`; PNGs under `.claude/memory/runs/dogfood-20261211/` (not committed).
- Mobile: iOS simulator against the same local stack, per screen: screenshot, one declared interaction, accessibility-label check; Android emulator render pass for every screen (depth per D8). The API base is confirmed by grepping the served bundle.
- Roles: free, standard, pro, family, admin, super_admin, fresh, other (cross-user). Roles are set server-side, never via `user_metadata`.
- Visual review: a fresh-context visual-verifier reads each route's four screenshots against `docs/design/CONSTITUTION.md` and records PASS or a finding; "non-blank" alone is not a pass.
- Journey 8 (cross-user) probes all 283 mutating handlers, built on `audit:idor`.

## Revisit triggers

- A production-build runtime lands (shards can grow to about 60 routes).
- A batch fails more than 20% of routes: check the instrument before filing findings.

## References

- route-inventory.md; ADR-0015; project memory notes on heap sharding, login hydration and runtime guards.

## Revision History

- 2026-12-11: created.
- 2026-12-11: critic cycle 1 (F-006): roles, visual review, mobile interactions, Android render, journey 8 scope.
