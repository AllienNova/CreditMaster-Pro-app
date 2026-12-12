# ADR-0030 — Upgrade security-critical dependencies first, then the model and Plaid SDKs one at a time

- **Status:** Proposed
- **Date:** 2026-12-11
- **Deciders:** engineering
- **Confidence:** medium (several changelogs read partially; research-notes.md "Unverified")
- **Related:** `docs/specs/dependency-upgrade-plan-2026-09-15.md`, ADR-0024, ADR-0029

## Context

1. `npm audit` on 2026-12-11: 69 vulnerabilities (3 critical, 26 high, 35 moderate, 5 low); production-only 21 with 1 critical in `next` (smoke-test-report.md; security-findings.md SEC-003). The CI audit step has `continue-on-error`, so it never blocks.
2. Installed vs latest: `openai` 6.0.0 → 7.73.0 (Node 22+), `@anthropic-ai/sdk` 0.71 → 1.20 (API version 2026-10-21), `@google/genai` 1.50 → 3.9 (Gemini Developer API default moves to `v1`), `plaid` 41 → 52 (research-notes.md §4). Runtime is Node 24.21.0 (CLAUDE.md §2).
3. The working tree is red on web types (24 errors) and 6 Jest suites, all in another session's uncommitted credit-repair work (smoke-test-report.md; verified with `git status` 2026-12-11).

## Decision

We will upgrade in this order, one dependency per commit with its tests green: (1) `next` and the other critical/high production advisories, then make the CI audit step blocking at `high`; (2) `@anthropic-ai/sdk`; (3) `openai`; (4) `@google/genai` with `apiVersion` set explicitly and moved to `dependencies`; (5) `plaid`; (6) add `@openai/agents` and `@google/adk` only when their adapters land.

## Rationale

- The `next` critical is reachable in production today; SDK upgrades are not.
- One dependency per commit keeps a failing upgrade bisectable.

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| Upgrade all at once | One pass | Unbisectable failures across four SDKs | Risk |
| `npm audit fix --force` | Fast | Pulls breaking majors silently | Hides breakage |

## Consequences

### Positive
- CI blocks new high/critical advisories after step 1.

### Negative
- Moderate advisories with no fix stay listed with a reason in `docs/ssot/health_metrics.md`.

### Neutral / follow-ups
- Step 0: the red working tree must be committed or parked by its owner before any upgrade (decision D1).

## Implementation notes

- Gates per step: `npm run lint`, `npm run type-check`, focused Jest on importers, `npm run build`, `npm audit --omit=dev --audit-level=high`.

## Revisit triggers

- A new critical advisory in a production dependency.
- `@openai/agents` or `@google/adk` publishes a breaking major during the program.

## References

- research-notes.md §4; security-findings.md SEC-003; smoke-test-report.md.
