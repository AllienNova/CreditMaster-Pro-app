# Security findings, program 2026-12-11

Reviewer: security-reviewer subagent. Read-only on source. Run date 2026-12-11.
Scope covered: Plaid storage, routes and webhook; FND-001 flag status; npm audit; tracked-secret scan.
Scope NOT covered (turn budget): see the last section. Severity: P0 blocking, P1 high, P2 medium, P3 low.

## Counts

P0: 2. P1: 4. P2: 3. P3: 2. Total 11.

## Findings

### SEC-001 (P0) App Store Connect private key is tracked in git
- Evidence: `git grep` for `-----BEGIN ... PRIVATE KEY` matched `mobile-app/credentials/asc_api_key.p8` (258 bytes, PEM private key header). Last touched in commit `8e5481d`. `git check-ignore` returned nothing, so it is not ignored. Value not printed.
- Exploit: anyone with repo read access (collaborators, CI logs, forks, a future public mirror) can sign App Store Connect API calls: upload builds, change app metadata, manage TestFlight testers.
- Fix: treat as compromised. Revoke the key in App Store Connect, issue a new one stored in Doppler or EAS secrets, `git rm --cached` the file, add `mobile-app/credentials/` to `.gitignore`, and purge history (owner approval needed for history rewrite).

### SEC-002 (P0) FND-001 deny-by-default is still off and fails open
- Evidence: `supabase/migrations/20260516000000_feature_flags.sql:15` seeds `('auth.deny_by_default', false, ...)`; no later migration updates it (grep of migrations for `deny_by_default` finds only line 15). `src/middleware.ts:256` only enforces when the flag reads true. `src/lib/flags/edge.ts` returns `false` on missing env, non-2xx or any exception, so a flag-read failure disables enforcement.
- Exploit: any `/api/*` route whose own `withAuth`/`withPermission` wrapper is missing or broken is reachable unauthenticated. New agent and Plaid routes added by this program have no middleware backstop.
- Fix: complete the staging soak, flip the flag, and once flipped make enforcement fail closed in production (treat read failure as enforce when `NODE_ENV=production`). Positive: CI now runs `audit:auth` and `test:auth-negative` (`.github/workflows/ci.yml:146-151`), which the CLAUDE.md launch condition required.

### SEC-003 (P1) Dependency vulnerabilities, and the CI audit step cannot fail
- Evidence: `npm audit --json`: 69 total (critical 3, high 26, moderate 35, low 5). `npm audit --omit=dev --json`: 21 total (critical 1, high 14, moderate 5, low 1). `.github/workflows/ci.yml:125-127` runs `npm audit --audit-level=high` with `continue-on-error: true`.
- Critical: `next` (direct; SSG/ISR cache poisoning GHSA-4jqv-mc3x-m676, GHSA-mcj8-r9mp-w47p; fix `next@15.5.29`), `handlebars` (dev tree), `cross-spawn` (dev tree).
- High, production tree: axios, dompurify, fast-xml-builder, follow-redirects, form-data, js-yaml, nanoid, next-auth, nodemailer, postcss, sharp, source-map-js, ws, zod. Dev-only high also includes cypress, extract-zip, brace-expansion, browserslist, @xmldom/xmldom, protobufjs, smol-toml, svgo, systeminformation, tmp, undici, joi.
- Relevance: axios and follow-redirects sit under the Plaid SDK's HTTP path; the follow-redirects advisories concern credential header leakage across redirects, and the Plaid client sends `PLAID-SECRET` as a header (`src/lib/financial/plaid-client.ts:36-40`).
- Fix: bump `next` to 15.5.29 or later, run `npm audit fix`, take the plaid SDK upgrade planned in BRIEF (41.3.0 to 52.x), then remove `continue-on-error` so high and critical block.

### SEC-004 (P1) Plaid webhooks are registered at a URL that does not exist
- Evidence: `src/lib/financial/plaid-service.ts:256` and `src/app/api/financial/plaid/hosted-link/route.ts:56` set `webhook: .../api/financial/plaid/webhook` (singular). The route directory is `src/app/api/financial/plaid/webhooks/` (plural), and the `PUBLIC_ROUTES.ts:34` entry is plural too. `next.config` `redirects()` has no rewrite for it.
- Exploit or impact: Plaid's ITEM_ERROR, PENDING_EXPIRATION and permission-revoked events 404. A user who revokes consent at their bank or through Plaid stays shown as connected, and the item-error handlers never run. The signed webhook path is dead code in production.
- Fix: use one constant for the path (plural) in both callers, and add a test asserting the registered URL resolves to an existing route.

### SEC-005 (P1) Raw Plaid SDK errors are logged and may carry the Plaid secret and tokens
- Evidence: `console.error(...,  error)` with the raw SDK error object at `src/app/api/financial/plaid/link-token/route.ts:20`, `exchange-token/route.ts:36`, `hosted-link/route.ts:82`, `src/lib/financial/plaid-service.ts:568-571` and `589-592`. The Plaid SDK is axios-based. An AxiosError has `config.headers`, which contains `PLAID-CLIENT-ID` and `PLAID-SECRET` here (`plaid-client.ts:38-39`), and `config.data`, which contains `public_token` or `access_token` on exchange and itemRemove calls. Whether Node's `console.error` prints those nested fields for this SDK version is unverified in this session.
- Exploit: anyone with log access (Vercel logs, Sentry, a log drain vendor) harvests the Plaid secret or a user's bank access token.
- Fix: log only `error.response?.data?.error_code`, `error_type`, `request_id` and the HTTP status through one `logPlaidError()` helper; add a test that the serialized log line contains neither the secret nor `access_token`.

### SEC-006 (P1, needs verification) GDPR erasure probably deletes the bank credential without revoking it at Plaid
- Evidence: `bank_connections` is in the SQL erasure cascade (`supabase/migrations/20260801000030_erasure_bank_connections.sql`, and `plaid_items` in earlier cascade arrays such as `20260731000220_erasure_type_cast_and_actor_email.sql:267`). A SQL cascade cannot call Plaid `/item/remove`. The only `itemRemove` call found is in `plaid-service.ts:582` (`removeConnection`). I did not confirm whether the erasure or account-delete route calls `removeConnection` for each connection before the RPC.
- Impact: after erasure the Item stays live at Plaid with no credential left to revoke it. Fynvita stays the data recipient, keeps getting billed, and the user believes they are disconnected. This is the same failure that `removeConnection`'s own comment warns about.
- Fix: in the erasure orchestrator, call `removeConnection` for every connection first. On a provider error, record a pending revocation and retry. Only after that run the SQL cascade. Add a test.

### SEC-007 (P2) Hosted Link accepts an arbitrary completion redirect URI and a caller-supplied userId
- Evidence: `src/app/api/financial/plaid/hosted-link/route.ts:27-30,47` takes `redirectUri` from the request body without an allowlist. Lines 32-45 take `userId` from the body; admins may mint a link token for any user (line 40).
- Exploit: a crafted client sends the user through Plaid Link to an attacker URL after completion, which works as a phishing landing page after a trusted bank flow. Plaid may enforce its own allowlist of redirect URIs (unverified). An admin can start a link session bound to another user's `client_user_id`.
- Fix: ignore the body `userId` and use `user.id`. Restrict `redirectUri` to a fixed allowlist (`fynvita://plaid-callback`, the universal-link domain).

### SEC-008 (P2) Link tokens request Auth and Identity for every user
- Evidence: `plaid-service.ts:253` and `hosted-link/route.ts:53` request `[Transactions, Auth, Identity]`. Auth returns account and routing numbers, and Identity returns name, address, phone and email.
- Impact: this collects more data than the features that read balances and transactions need (data minimization; GLBA and GDPR Art. 5(1)(c)). I did not grep whether account numbers reach logs or storage.
- Fix: request only `Transactions` by default. Ask for Auth or Identity per feature, at the moment it is needed.

### SEC-009 (P2) `.env.production.example` carries values for key-named variables
- Evidence: `.env.production.example:19-20` has non-empty values for `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` (values not printed). I did not verify whether they are placeholders or real keys.
- Fix: confirm they are placeholders. If either is a real key, treat it as compromised and rotate.

### SEC-010 (P3) Plaid webhook verifier skips key expiry and replay tracking
- Evidence: `src/lib/financial/plaid-webhook-handler.ts:276-303` caches the JWK for a TTL and never checks the key's `expired_at`. Replay protection relies only on `maxTokenAge: "5 min"` (line 253). There is no `webhook_id` deduplication like the Stripe `processed_webhook_events` pattern.
- Positive: ES256 is pinned, the body SHA-256 is compared in constant time, and missing or invalid signatures return 401 (`webhooks/route.ts:56-75`).
- Fix: reject keys whose `expired_at` is set, and deduplicate on body hash plus `item_id` inside a 5-minute window.

### SEC-011 (P3) Supabase local-demo JWTs in tests
- Evidence: the secret scan matched `src/lib/commerce/affiliate/__tests__/commission-calculator.integration.test.ts` and `src/lib/financial/__tests__/financial-aggregation-service.integration.test.ts:61,76,78`. The decoded `iss` is `supabase-demo`, which is the public default key for the local stack. Not a secret.
- Fix: none needed. Optionally load them from `supabase status` output so the secret scanner stops flagging them.

## Verified positives (Plaid storage)
- The access token is encrypted at rest: `bank_connections.access_token_encrypted BYTEA` via `pgp_sym_encrypt`, with the row id and provider bound into the plaintext (`supabase/migrations/20260801000020_bank_connections_provider_model.sql:104,195-262`). The key comes from `BANK_TOKEN_ENCRYPTION_KEY` (32 characters or more, `plaid-service.ts:38-41`) and never lives in the database. The plaintext column is dropped (lines 286-298).
- RLS is enabled with zero policies. anon and authenticated are revoked, and only service_role has grants (lines 332-336). The get and set RPCs are REVOKEd from PUBLIC and granted to service_role only (lines 271-274).
- `financial_accounts`: authenticated users can SELECT their own rows only, with no client write policy (`20260731000006_plaid_items_accounts.sql:173-189`).
- `link-token` and `exchange-token` use `withPermission("financial:link_accounts")` and take the user id from the session, not the body (`link-token/route.ts:6-13`, `exchange-token/route.ts:6-23`). Reads and deletes are scoped on `user_id` (`plaid-service.ts:374,433,544,608`).
- `removeConnection` revokes at Plaid before deleting locally and refuses to delete when decryption fails (`plaid-service.ts:536-625`).

## Not reviewed (turn budget), for the lead to assign
1. Item 2, all of it: agent and LLM security. This covers prompt-injection paths from credit reports, transactions, news, documents and chat into acting tools; action-executor authorization; PII sent to model vendors and logs; output validation; and the trading AUTONOMOUS-mode gates that stand between an agent and a live order. Under the OWASP LLM Top 10 this is the largest open risk for the AgentRuntime work.
2. Mobile SecureStore usage (`mobile-app/src/**`).
3. Item 4: re-checking the open items in `docs/specs/security-findings.md` and `docs/ssot/gap_analysis.md`.
4. A grep for account and routing numbers in logs, and the Plaid `income`, `investments`, `liabilities` and `enrich` routes.
5. Whether the erasure and account-delete flow calls `removeConnection` (SEC-006 confirmation).
6. A full rather than pattern-based secret scan, for example gitleaks over history.
