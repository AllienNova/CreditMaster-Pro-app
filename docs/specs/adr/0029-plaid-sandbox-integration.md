# ADR-0029 — Plaid on SDK 52 in sandbox: transactions/sync, one webhook URL, server-only tokens

- **Status:** Proposed (owner chose sandbox on 2026-12-11)
- **Date:** 2026-12-11
- **Deciders:** engineering; owner (products enabled, production access later)
- **Confidence:** medium (Plaid changelog for 45, 46 and the second half of the file unread; research-notes.md §4)
- **Related:** ADR-0025, `docs/specs/program-20261211/integration-review.md` INT-001..006, INT-021..024; security-findings.md SEC-004..SEC-010; contract `docs/specs/program-20261211/contracts/plaid.yaml`

## Context

1. Webhook URL registered as `/api/financial/plaid/webhook` (`src/lib/financial/plaid-service.ts:256`, `src/app/api/financial/plaid/hosted-link/route.ts:56`) while the route is `/api/financial/plaid/webhooks`; no item webhook reaches the handler. Verified 2026-12-11.
2. Mobile Hosted Link reads `public_token` from the redirect; Plaid delivers it through the `SESSION_FINISHED` webhook or `/link/token/get` (INT-002), so mobile linking cannot finish.
3. Transactions use `/transactions/get` and read the first page only (INT-005). Liabilities, investments, income and enrich have routes but no table and no screen (integration-review.md Plaid wiring).
4. Raw Plaid SDK errors are logged and may carry `PLAID-SECRET` and access tokens (INT-004, SEC-005). Two routes accept access tokens or webhook URLs from the request body (INT-003).
5. Access tokens are encrypted at rest with pgcrypto and readable only by `service_role` (security-findings.md positives). `plaid` 41 → 52 crosses a new SDK architecture at 51, with the old one under `plaid/legacy` (research-notes.md §4).

## Decision

We will upgrade to `plaid` 52, register one webhook URL constant (`/api/financial/plaid/webhooks`) verified with Plaid's JWT/JWK flow plus key expiry and replay checks, move transactions to `/transactions/sync` with a stored cursor, finish mobile Hosted Link through `/link/token/get`, and never accept a token or URL from a client body.

## Rationale

- `/transactions/sync` is Plaid's incremental method and removes the first-page-only bug.
- One constant removes the path drift that caused INT-001.
- A redacting error wrapper is the only place Plaid errors are logged, closing INT-004.

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| Stay on 41 with `plaid/legacy` semantics | No migration | Owner asked for current; misses fixes | Upgrade is in scope |
| `react-native-plaid-link-sdk` on mobile | Native Link UX | New native module and EAS build | Hosted Link works once INT-002 is fixed; revisit later |
| Ship liabilities/investments/income UI now | Fuller product | No tables or screens yet | Planned as M4 capability, not a fix |

## Consequences

### Positive
- Sandbox Link, exchange, accounts, transactions/sync and webhooks run end to end in dogfood.

### Negative
- Products wired as API-only stay hidden until their tables and screens exist.

### Neutral / follow-ups
- GDPR erasure calls `/item/remove` before deleting the row (SEC-006).
- Link tokens request only the products a flow needs (SEC-008).

## Implementation notes

- Order: upgrade to 52 first (R-PLD-00); only the version-independent log fix (R-PLD-02a) lands before it.
- `src/lib/plaid/client.ts` (new): one configured client, `PLAID_ENV=sandbox`, secrets from Doppler.
- `src/lib/plaid/errors.ts` (new): maps Plaid errors to `{code, type, requestId}`; strips headers and config.
- Migration: `plaid_items.transactions_cursor text`.
- Tests: webhook signature valid/invalid/expired/replayed; sync pagination with `has_more`; erase revokes item.

## Revisit triggers

- Owner requests production access (Plaid app review, OAuth institutions, security questionnaire).
- Plaid deprecates Hosted Link for mobile or changes webhook verification.

## References

- integration-review.md; contracts/plaid.yaml; https://plaid.com/docs/api/products/transactions/#transactionssync ; https://plaid.com/docs/api/webhooks/webhook-verification/

## Revision History

- 2026-12-11: created.
- 2026-12-11: critic cycle 1 (F-003): upgrade-first ordering.
