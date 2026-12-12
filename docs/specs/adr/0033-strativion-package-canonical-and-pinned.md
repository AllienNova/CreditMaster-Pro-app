# ADR-0033 — The Strativion Package is canonical for trading; Fynvita pins one version and records it on every order

- **Status:** Accepted (owner, grilling session 2026-12-12, Q18 and the versioning follow-up)
- **Date:** 2026-12-12
- **Deciders:** owner
- **Confidence:** high on the rule; the newer package version is not yet in the repo
- **Related:** ADR-0026, ADR-0034, `docs/strativion-autonomous-trading-package/` (v2.5.0-rc1 in repo), regulatory-review.md TR-07, TR-08

## Context

1. The package declares itself the canonical source for risk budgets, modes, regimes, compliance gates and the order admission sequence: "Canonical thresholds live here — not in app code" (`docs/strativion-autonomous-trading-package/README.md`).
2. The code's 30 "laws" (`src/lib/trading/compliance/law-definitions.ts`) do not match the 30 Laws of Trading in `canonical/laws/law.catalog.yaml`: all 30 names differ by position (Position Size Limit vs Market Inertia, and so on), checked 2026-12-12.
3. The package's compliance gate (README §8.3) still lists PDT counters; FINRA replaced the PDT rule effective 2026-06-04 (TR-07).
4. The owner holds a newer package version on another machine.

## Decision

We will treat the Strativion Package as the single source of truth for Laws of Trading, Modes, Admission Gates and thresholds; pin exactly one package version in the repo; change it only by importing a new version through the package's governance process in its own commit; and store on every order the package version whose Admission Sequence admitted it.

## Rationale

- One corpus, many apps: thresholds in app code drift, as the 30-name mismatch shows.
- Recording the version per order makes every trade explainable after the rules change.

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| Code is the source, package is documentation | No import work | Drift already present; two truths | Owner decision |
| Load the package at runtime from a URL | Instant updates | Unpinned behaviour; supply-chain risk | Unreviewable changes |

## Consequences

### Positive
- `law-definitions.ts` and the gates become generated or validated from the package; drift becomes a failing test.

### Negative
- Trading tasks that read the package wait for the newer version (R-OWN-06).

### Neutral / follow-ups
- PDT removal is a package change first, then code.
- UI copy says "Laws of Trading" as principles, never legal requirements (TR-08).

## Implementation notes

- Package version constant plus manifest hash check at boot; test fails if code thresholds differ from the pinned package.
- `orders.admission_package_version` column (+ down migration).

## Revisit triggers

- The package changes its schema or governance process.
- A regulator requires a different record of pre-trade controls.

## References

- Strativion README §4-§9; `canonical/laws/law.catalog.yaml`; `canonical/policy/policy.order-lifecycle.yaml`.
