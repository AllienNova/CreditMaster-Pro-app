# ADR-0023 — Passkey login is off until it verifies the assertion

- **Status:** Proposed (owner decision D2 in [review-20261205-remediation.md](../review-20261205-remediation.md), deadline 2026-12-19; resolves the deferral in `20261022000310:23-24`)
- **Date:** 2026-12-05
- **Deciders:** owner (product feature, authentication); engineering proposes
- **Confidence:** high
- **Related:** [ADR-0012](0012-mfa-enforcement-and-backup-code-recovery.md) (MFA), `supabase/migrations/20261022000310_clients_write_no_tables.sql`

## Context

1. `src/app/api/auth/webauthn/authenticate/verify/route.ts:108-112` says "For now, we trust that the credential exists and matches". It checks no signature, authenticator data, RP ID hash, origin or sign count. When a credential id exists and `clientData.challenge` equals a stored challenge, it returns a Supabase magic-link `action_link` (`:144-187`), a full sign-in for that user.
2. The route is public (`src/lib/auth/PUBLIC_ROUTES.ts:18-19`). `PasskeyLoginButton.tsx` calls it.
3. It is not exploitable today only because it reads with the anon client and no session, so RLS hides every credential and verify answers 401. Passkey login does not work for anyone.
4. `webauthn_challenges` has the policy `FOR ALL USING (true) WITH CHECK (true)` (`20260204000001_webauthn_tables.sql:78-82`): anyone holding the public anon key can read every pending challenge and user id, and delete or overwrite rows.
5. `20261022000310` keeps both tables client-writable "until the owner decides on passkey login". The obvious fix for (3), switching to the service role, turns (1) into unauthenticated account takeover.
6. `@simplewebauthn/server` is not a dependency (`package.json`).

## Decision

Passkey login and registration are turned off: all five WebAuthn routes (`authenticate`, `authenticate/verify`, `register`, `register/verify`, `credentials`) answer 404 unless a `passkey_login` flag is on, the two public ones leave `PUBLIC_ROUTES.ts`, `PasskeyLoginButton` and `PasskeyManagement` (`src/app/settings/security/page.tsx:96`) render nothing, and the WebAuthn tables lose all client access. Passkeys return as a separate feature that verifies assertions with a maintained library and mints the session server-side.

## Rationale

- The feature does nothing for users today, so turning it off costs nothing and removes a one-line path to account takeover.
- Closing the tables removes the challenge leak independently of the route fix.
- Doing verification properly (library, counter persistence, server-side session instead of returning a link) is a feature with its own spec, not a remediation item.

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| Build verification now with `@simplewebauthn/server` | Ships passkeys | New dependency, registration-path audit, session minting redesign; larger than this remediation | Out of scope; the owner can pick it instead (D2) |
| Leave as is with a warning comment | No work | The next person to "fix" passkeys opens takeover; challenge leak stays | Leaves a live leak and a trap |
| Remove the routes and tables entirely | Smallest surface | Loses the schema for a later build; a drop is not reversible | A flag is reversible |

## Consequences

### Positive
- No public route issues a sign-in link without verification.
- The anon key can no longer read or delete challenges.

### Negative
- Passkey login stays unavailable (as it is today, in practice).

### Neutral / follow-ups
- New migration: drop the `USING (true)` policy, revoke all on both tables from `anon` and `authenticated`, remove both from the `20261022000310` exception list and from `client_writes_test.sql`'s allow-list.
- `audit:auth` inventory and `test:auth-negative` updated.
- For the later passkey feature spec: `register/verify/route.ts` must be checked for attestation verification and for taking `user_id` from the session, not the body (security review H1 note).
- If the owner has not decided by 2026-12-19, this default applies, because it closes a live anon-key leak.

## Revisit triggers

- The owner schedules passkeys as a feature; that spec supersedes this ADR.
- Supabase ships native passkey support for Auth.
