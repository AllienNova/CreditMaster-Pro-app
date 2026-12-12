# ADR-0027 — Credit-repair features are contained until the CROA posture is decided

- **Status:** Proposed (owner decision D4; counsel review required for the legal conclusion)
- **Date:** 2026-12-11
- **Deciders:** owner; outside counsel; engineering (containment and disclosures)
- **Confidence:** high that the code contradicts the Terms; low on the legal outcome until counsel reviews
- **Related:** ADR-0017, ADR-0019, ADR-0020, ADR-0021, `docs/specs/program-20261211/regulatory-review.md` CR-01..CR-12

## Context

1. The Terms say Fynvita does not "Act as a credit repair organization" or "Communicate with credit bureaus on your behalf" (`src/app/terms/page.tsx:211,214`). `POST /api/credit-bureau/dispute` calls `CreditBureauService.submitDispute` (`src/app/api/credit-bureau/dispute/route.ts:74`), which sends to a bureau. Verified 2026-12-11.
2. Plans sell "AI disputes/mo" billed monthly in advance and prepaid credit packs (CLAUDE.md §10; ADR-0017, ADR-0021). The review reads this as a likely CROA advance-fee problem, 15 USC 1679b(b), with California Civil Code 1789.13 the same (regulatory-review.md CR-01, CR-02).
3. The 1679c consumer rights statement and the 1679d written contract with 3-day cancellation are absent (CR-03, CR-04).
4. Hardcoded success rates (42-72%) and point-gain estimates have no data source; `audit:claims` does not read them (CR-06).
5. Every bureau report pull sends `consumer_consent: true` and `permissible_purpose: "ACCOUNT_REVIEW"` as constants (`src/lib/credit-bureau/credit-bureau-service.ts:612-613`, verified 2026-12-11), whether or not the user consented; a consumer pulling their own file is a different FCRA 604(a)(2) purpose than account review (integration-review.md INT-014).

Pulls are contained too: `credit_bureau_pull` flag (default off outside sandbox) until a recorded, timestamped consent row exists per pull and the purpose comes from the request type, not a constant.

## Decision

We will turn off bureau submission (`credit_bureau_submit` flag, default off, route answers 404), remove unsourced success-rate and point-gain numbers, and keep letter generation as user-sent self-help until the owner, with counsel, picks one posture: (A) self-help tool priced without dispute quotas, or (B) a CROA-compliant CRO with 1679c/1679d documents and post-performance billing.

## Rationale

- Containment ends the direct Terms contradiction today without choosing the business model for the owner.
- Both postures keep the letter generator; only billing and disclosures differ.

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| Keep everything, add a disclaimer | No work | A disclaimer does not change CRO status (Stout v. FreeScore, 9th Cir. 2014, per review) | Does not address the risk |
| Drop credit repair entirely | No CROA exposure | Removes a core product line | Owner decision, not engineering |

## Consequences

### Positive
- No bureau transmission while the Terms say there is none.

### Negative
- Dogfood of bureau submission is limited to the flag-on path in a sandbox, if the bureau vendor offers one (unverified).

### Neutral / follow-ups
- If (B): billing changes touch ADR-0017 and ADR-0021 and need new ADRs.

## Implementation notes

- Flag `credit_bureau_submit` in `src/lib/flags`; route guard returns 404 when off.
- Claims gate (`audit:claims`) extended to numeric success-rate and point-gain literals.

## Revisit triggers

- Counsel opinion; owner choice of (A) or (B); any CFPB or FTC action against AI dispute services.

## References

- regulatory-review.md CR-01..CR-12; `src/app/terms/page.tsx:205-216`.
