# Integration review: external systems (program 2026-12-11)

Scope: Plaid, Alpaca, DriveWealth, market-data vendor (ADR-0005), credit bureaus, dispute-letter mailing,
AIML gateway and direct OpenAI / Anthropic / Google model APIs, Stripe (checkout + webhooks only).
Method: read-only source review on branch `feat/uiux-review` (working tree includes another session's
uncommitted edits; nothing was modified), `npm view <pkg> version` on 2026-12-11, and vendor docs fetched
the same day. No sandbox call was made to any vendor. Every finding below is from source reading; none was
reproduced against a live or sandbox endpoint. Unverified items say so.

Derived contracts (OpenAPI 3.1, target state with current deviations noted under `x-current-deviation`):
`contracts/plaid.yaml`, `contracts/trading-orders.yaml`, `contracts/market-data.yaml`,
`contracts/credit-bureau.yaml`, `contracts/ai-chat.yaml`, `contracts/payments-stripe.yaml`. They follow
`docs/specs/contracts/_route-contract-template.md` (auth from the guard, `{error, message}` error model,
idempotency on external writes, shared limiter, PII class, observability).

## 1. Version matrix

Command: `node_modules/<pkg>/package.json` version vs `npm view <pkg> version` (run 2026-12-11).

| Package | Installed | Latest | Gap | Notes |
|---|---|---|---|---|
| plaid | 41.3.0 | 52.2.0 | 11 majors | `PlaidEnvironments` in 41.3.0 has only `production` and `sandbox` (`node_modules/plaid/dist/configuration.js:17-20`) |
| stripe | 19.1.0 | 23.3.0 | 4 majors | apiVersion pinned `2025-09-30.clover` (`src/lib/payment/stripe-service.ts:83`, `src/lib/commerce/payments/payment-router.ts:69`, `src/lib/commerce/payouts/payout-service.ts:45`) |
| openai | 6.0.0 | 7.73.0 | 1 major | used for AIML gateway and direct OpenAI/DeepSeek/Mistral |
| @anthropic-ai/sdk | 0.71.2 | 1.20.0 | pre-1.0 to 1.x | |
| @google/genai | 1.50.1 | 3.9.0 | 2 majors | |
| jose | 4.15.9 | 6.3.1 | 2 majors | Plaid webhook JWT verification |
| resend | 6.8.0 | 6.44.0 | minor | out of scope except as a note |
| ws | 8.18.3 | 8.23.2 | minor | |
| Alpaca | raw `fetch`, REST `/v2` | n/a | | no `@alpacahq/*` SDK; `/v2` is the current Trading and Market Data path |
| DriveWealth | raw `fetch`, `/back-office` | n/a | | |
| Bureaus | raw `fetch` | n/a | | endpoint paths unverified against vendor docs |
| Mobile Plaid | none | n/a | | `react-native-plaid-link-sdk` is not in `mobile-app/package.json`; mobile uses Hosted Link |

## 2. Cross-cutting observations

- **No HTTP timeouts** on any raw `fetch` integration: Alpaca `src/lib/trading/brokers/alpaca-broker.ts:576-602`,
  DriveWealth `src/lib/trading/brokers/drivewealth-broker.ts:682-715`, bureaus (`equifax-client.ts:78`,
  `experian-client.ts:50`, `transunion-client.ts:91`). Plaid's axios client is built without `timeout`
  (`src/lib/financial/plaid-client.ts:34-42`; axios default is 0 = none). The only explicit timeouts found:
  Finnhub connector `timeout: 15000` (`src/lib/connectors/market-data/finnhub-connector.ts:923`) and the
  health probes `withTimeout` (`src/lib/monitoring/service-probes.ts:66`). OpenAI and Anthropic SDKs
  apply their own defaults (10 min timeout, 2 retries per their READMEs: github.com/openai/openai-node,
  github.com/anthropics/anthropic-sdk-typescript; re-verify on upgrade). @google/genai default: unverified.
- **No circuit breaker** on Plaid, brokers, bureaus or payment calls. `CircuitBreaker` exists only in
  `src/lib/connectors/registry.ts`, `src/lib/connectors/health-monitor.ts` and trading agent/execution code.
- **Observability is `console.*` only.** `src/lib/monitoring/error-tracking.ts:80` has
  `// Sentry.captureException(...)` commented out; `package.json` has no Sentry, OpenTelemetry, pino or
  winston dependency. No per-vendor latency, error-rate or quota metric exists.
- **Real-sandbox integration tests: none** for any vendor. `grep` for `sandboxPublicTokenCreate`,
  `sandbox.plaid.com`, `paper-api.alpaca` in tests found only unit tests with `fetch`/SDK mocks
  (`src/lib/trading/__tests__/alpaca-broker.test.ts`). The two "real" integration suites
  (`src/__tests__/integration/service-integration.test.ts:34`,
  `src/app/api/credit-repair/__tests__/integration-real.test.ts:27`) gate on Supabase credentials only.

## 3. Plaid (sandbox per owner decision 3)

### 3.1 Call sites

| Surface | Route (file:line) | Service / SDK call | DB table | Web UI | Mobile UI |
|---|---|---|---|---|---|
| Link token | `src/app/api/financial/plaid/link-token/route.ts:6` (POST, `financial:link_accounts`) | `plaidService.createLinkToken` `src/lib/financial/plaid-service.ts:247-265` -> `linkTokenCreate` | none | `src/lib/plaid/open-plaid-link.ts:89` used by `src/app/onboarding/connect/page.tsx:18` | `mobile-app/src/services/api/financial.ts:811` |
| Hosted Link | `src/app/api/financial/plaid/hosted-link/route.ts:19` | direct `client.linkTokenCreate` with `hosted_link` (`:49-61`) | none | n/a | `mobile-app/src/components/PlaidHostedLink.tsx:193` used by `mobile-app/app/onboarding/connect.tsx`, `mobile-app/app/settings/connected-accounts.tsx:403` |
| Exchange | `src/app/api/financial/plaid/exchange-token/route.ts:6` | `exchangePublicToken` `plaid-service.ts:271` -> `itemPublicTokenExchange`; `storeAccessToken` `:296-350` (encrypted via RPC `set_bank_connection_token`) | `bank_connections` (`supabase/migrations/20260801000020_bank_connections_provider_model.sql:74`) | onboarding connect | `PlaidHostedLink.tsx` `exchangeToken` |
| Accounts | via exchange + `/api/financial/accounts`, `/api/financial/connections` (`src/app/api/financial/connections/route.ts:30`, `[connectionId]/route.ts:51`) | `syncAccounts` `plaid-service.ts:637` -> `accountsGet`; `removeConnection` `:534` -> `itemRemove` `:582` | `financial_accounts` (`20260731000006_plaid_items_accounts.sql:124`) | `src/app/settings/connected-accounts/page.tsx` | `mobile-app/app/settings/connected-accounts.tsx` |
| Transactions | exchange (`exchange-token/route.ts:28`) and webhook | `syncTransactions` `plaid-service.ts:868-921` -> `transactionsGet` `:881` | `transactions` (`20260726000000_m0_live_bug_reconcile.sql:77`, PK `id TEXT`) | transactions screens via DB | via `/api/financial/*` |
| Liabilities | `src/app/api/financial/plaid/liabilities/route.ts:24` | `plaidLiabilitiesService.getLiabilities` `src/lib/financial/plaid-liabilities-service.ts:83-111` -> `liabilitiesGet` | **none** (0 `.from(` calls) | **none found** | **none found** |
| Investments | `src/app/api/financial/plaid/investments/route.ts:20` (GET), `:92` (POST) | `plaid-investments-service.ts:73,118` -> `investmentsHoldingsGet`, `investmentsTransactionsGet` | **none** | **none found** | **none found** |
| Income | `src/app/api/financial/plaid/income/route.ts:29` (GET), `:126` (POST) | `plaid-income-service.ts:178,208,240,272,305` -> `incomeVerificationCreate/PaystubsGet/TaxformsGet`, `creditBankIncomeGet/Refresh` | **none** | **none found** | **none found** |
| Enrich | `src/app/api/financial/plaid/enrich/route.ts:24` | `plaid-enrich-service.ts:148,213` -> `transactionsEnrich`, `categoriesGet` | none | none found | none found |
| Webhooks | `src/app/api/financial/plaid/webhooks/route.ts:38` (public, `src/lib/auth/PUBLIC_ROUTES.ts:34`) | `plaid-webhook-handler.ts:177` dispatch; ES256 JWT + body SHA-256 verification `:228-275`, key via `webhookVerificationKeyGet` `:283` | `transactions`, `bank_connections` | n/a | n/a |
| Probe | `src/lib/monitoring/service-probes.ts:24-26` | | | | |

UI evidence: `grep -rln "plaid/(liabilities|income|investments|enrich)"` over `src`, `mobile-app/app`,
`mobile-app/src` (excluding tests and `generated-openapi-spec.ts`) returns only the route files.
`src/components/financial/PlaidLinkButton.tsx` imports the link helper but no page under `src/app` imports it.

### 3.2 Wired end to end vs stubbed

- **Wired end to end:** link token (web), exchange, accounts, transactions (first page only, see INT-005),
  connection list/remove, webhook signature verification, item error / pending-expiration flags.
- **Wired API only, no persistence and no UI:** liabilities, investments, income (paystubs, tax forms), enrich.
- **Stubbed / refused:** bank income GET returns 501 by design (`income/route.ts:36-47`, FND-038).
- **Broken:** mobile Hosted Link completion (INT-002); all Plaid webhooks for newly linked items (INT-001).
- **Products requested at Link:** `Transactions, Auth, Identity` only (`plaid-service.ts:253`,
  `hosted-link/route.ts:52`). Liabilities, Investments and Income are not requested or listed in
  `additional_consented_products`, so their endpoints depend on post-Link product addition. Whether
  sandbox allows that without consent for each product: unverified (see plaid.com/docs/link/initializing-products/).
- **Mobile mechanism:** Hosted Link in a WebView or system browser with deep link `fynvita://plaid-callback`
  (`PlaidHostedLink.tsx:6-7,111`). Not `react-native-plaid-link-sdk`.
- **Tables:** `bank_connections`, `financial_accounts`, `transactions`, `plaid_items` all exist in
  `supabase/migrations/` (paths above). No table exists for liabilities, holdings, investment
  transactions, income, or a Plaid `user_token` (required for bank income).

### 3.3 Resilience profile

| Property | State | Evidence |
|---|---|---|
| Auth | `PLAID-CLIENT-ID` / `PLAID-SECRET` headers from `PLAID_CLIENT_ID`, `PLAID_SECRET`; env from `PLAID_ENV` | `plaid-client.ts:9-11,36-41` |
| Timeout | none | `plaid-client.ts:34-42` |
| Retry | none client-side; webhook relies on Plaid redelivery on 500 | `webhooks/route.ts:96-105`, `plaid-service.ts:950-956` |
| Idempotency | transactions upsert on deterministic `id = itemId_transactionId` (`plaid-service.ts:890,930`); exchange is not idempotent (public token single-use; no unique constraint on `(provider,item_id)` was found in the migration grep) | |
| Rate limit | 429 not handled; error code extracted generically `plaid-service.ts:223` | |
| Error model | routes return generic 500 strings; services `catch (e) { throw e }` | `plaid-liabilities-service.ts:109-111`, `plaid-service.ts:262-264` |
| Observability | `console.error("...", error)` with the raw SDK error | all `plaid/*/route.ts` catch blocks, e.g. `exchange-token/route.ts:36` |
| PII | access token encrypted at rest (`plaid-service.ts:296-350`, migration `20260801000020`); raw SDK errors logged (INT-004) | |
| Test double | unit tests mock the SDK; webhook verifier injectable (`plaid-webhook-handler.ts` `setVerifier`) | |
| Real sandbox test | none | section 2 |

## 4. Alpaca (`src/lib/trading/brokers/alpaca-broker.ts`)

- Base URLs: paper `https://paper-api.alpaca.markets`, live `https://api.alpaca.markets` (`:136-138`);
  data `https://data.alpaca.markets` (`:121`); WS `wss://stream.data.alpaca.markets/v2/iex` (paper) or
  `/v2/sip` (live) (`:606-608`). All `/v2` paths, current.
- Auth: `APCA-API-KEY-ID` / `APCA-API-SECRET-KEY` headers (`:586-588`); secret names `ALPACA_API_KEY`,
  `ALPACA_API_SECRET` read in `src/app/api/trading/orders/route.ts:366-367` and
  `src/app/api/trading/signals/route.ts:61-62`.
- Idempotency: `client_order_id` passed when present (`:290`). `order-manager.ts:187` sets it to the
  internal order id on the managed path, which gives broker-side dedupe. Alpaca rejects duplicate
  `client_order_id` per its Create Order docs (unverified this session; docs.alpaca.markets/reference/postorder).
- Rate limit: Alpaca documents 200 requests/min per account for Trading API, 429 on excess
  (alpaca.markets/support/usage-limit-api-calls). The client has no 429 handling or backoff.
- Timeout / retry / circuit breaker: none (`:576-602`).
- WebSocket: no reconnect, `onerror`/`onclose` swallow (`:640-650`); `last` price is set from the bid
  (`:626`); `connect()` opens a socket per call (`:147`) and the live order route calls `connect()` per request
  (`orders/route.ts:383`) without `disconnect()`.
- Live path design: live orders use platform env keys for every user (`orders/route.ts:365-381`, `paperTrading: false`)
  selected when the user's `broker_connections` row has `paper_trading = false` (`:305-315`). No writer of
  `broker_connections` exists in `src/` and the table is service-role only
  (`supabase/migrations/20260915000000_rls_user_scoped_tables.sql:31`), so the path is latent today (INT-007).
- Test double: `PaperTradingEngine` (`orders/route.ts:333-347`) and mocked-fetch unit tests. No paper-API test.

## 5. DriveWealth (`src/lib/trading/brokers/drivewealth-broker.ts`)

- Base URLs: sandbox `https://bo-api.drivewealth.io`, "live" `https://api.drivewealth.io` (`:156-158`).
  DriveWealth's published servers are `https://bo-api.drivewealth.io/back-office` (sandbox) and
  `https://bo-api.drivewealth.net/back-office` (production) (developer.drivewealth.com/apis/docs/authorization;
  server list via apis.io/providers/drivewealth). The production host in code does not match (INT-010).
- Auth: `POST /back-office/auth/tokens` with `dw-client-app-key` (`:658-662`), bearer + app key on calls,
  one re-auth on 401 (`:689-712`). Credentials come from the caller (`connect(credentials)`); no env name read.
  `DRIVEWEALTH_API_KEY`/`DRIVEWEALTH_API_URL` listed in CLAUDE.md are not read anywhere in `src/` (grep).
- Idempotency: `refID` set from `clientOrderId` (`:326`); whether DriveWealth dedupes on `refID`: unverified.
- OCO emulated as two independent `POST /back-office/orders` in `Promise.all` (`:447-450`) with no linkage or
  cancel-on-fill (INT-011).
- Webhook consumer `src/lib/trading/brokers/drivewealth-webhook-consumer.ts` has no route and no signature
  verification; nothing under `src/app` imports it.
- Reachability: only `broker-factory.ts:183` constructs it; no route selects `"drivewealth"`.
- Timeout / retry / 429 / circuit breaker: none.

## 6. Market data (ADR-0005)

ADR-0005 (`docs/specs/adr/0005-market-data-vendor.md`) makes Alpaca Market Data canonical. Code drift:
`/api/investments/quote/[symbol]`, `/quotes`, `/historical/[symbol]` and `/api/trading/backtest` still use
`UnifiedMarketDataService` (Alpha Vantage -> Polygon -> CoinGecko, `src/lib/investments/market-data-service.ts:683-686`,
env `ALPHA_VANTAGE_API_KEY`, `POLYGON_API_KEY`, `POLYGON_TIER`). Finnhub (`src/lib/connectors/market-data/finnhub-connector.ts`)
has retry, 429 handling (`:798`) and a 15 s timeout (`:923`); Polygon client handles 429 (`src/lib/integrations/polygon.ts:327`).
The synthetic-candle fabrication is removed (`src/lib/investments/services/MarketDataService.ts:7-11,127`).
No IEX/delayed disclaimer was located (grep for "IEX" in `src/app`, `src/components`: not run to completion, unverified).

## 7. Credit bureaus (`src/lib/credit-bureau`)

- Clients: Equifax `https://api.sandbox.equifax.com/business/oneview/v1/...` (`equifax-client.ts:48-49,131-132`),
  Experian OAuth `.../oauth2/v1/token` + `consumerservices/credit-profile/v2/credit-report` (`experian-client.ts:45-46,92-93`),
  TransUnion `netaccess(-test).transunion.com/tuapi/...` (`transunion-client.ts:48-49,145-146`). Whether these paths
  exist in each vendor's current API catalog: unverified. All three are B2B products that require a signed
  subscriber agreement; no contract or credential evidence exists in the repo (hypothesis: a reseller such as a
  consumer-permissioned credit API would be the realistic path; owner decision).
- Secrets: `<BUREAU>_API_KEY|_API_SECRET|_CLIENT_ID|_BASE_URL`, `BUREAU_API_ENVIRONMENT`
  (`credit-bureau-service.ts:129-153`) plus a legacy set (`:539-561`) with different names
  (`EXPERIAN_CLIENT_SECRET`, `EXPERIAN_SANDBOX`, `TRANSUNION_SUBSCRIBER_ID`, `*_ENVIRONMENT`).
- Mock fallback on failure removed (`:576-600`); mock adapter only by explicit init.
- PII: `getUserPII` selects `profiles.*` and sends `ssn: profile.ssn || ""` (`:1199-1211`). No `ssn` column
  exists in any migration (grep `ssn` over `supabase/migrations/*.sql` returned nothing), so every live pull
  would send an empty SSN.
- FCRA: request hard-codes `consumer_consent: true` and `permissible_purpose: "ACCOUNT_REVIEW"` (`:612-613`)
  regardless of whether a consent record exists (INT-014).
- Bureau error text is interpolated into thrown errors (`equifax-client.ts:91`), which can carry echoed PII
  into logs.
- Timeout / retry / idempotency (dispute submit) / circuit breaker: none. Tests: mocked fetch only
  (`src/lib/credit-bureau/__tests__/*`).

## 8. Dispute-letter mailing

No mailing provider is integrated. `grep -rniE "lob\.com|LOB_API|postgrid|click2mail|certifiedMail|sendLetter"`
over `src` returns no client; letters are generated (`src/app/api/disputes/generate/route.ts`,
`src/lib/disputes/dispute-letter.ts`) and the copy tells the user to send certified mail
(`src/lib/advanced-dispute-engine.ts:238`, `src/lib/credit-repair/credit-repair-service.ts:185`). Not a gap
by itself; a mail API would be a new capability (hypothesis) needing an ADR.

## 9. AI: AIML gateway and direct vendor APIs

- AIML: `new OpenAI({ baseURL, apiKey })` (`src/lib/aiml-service.ts:71-74`), env `AIML_API_KEY`, `AIML_BASE_URL`,
  default `https://api.aimlapi.com/v1` (`:54-58`). 13 non-test importers of `aiml-service` bypass the router.
- Router: `src/lib/model-router.ts` routes by prefix through `src/lib/ai/providers/registry.ts:63-64`, falls
  to the next model on `retryable` errors, throws on non-retryable (`model-router.ts:429-474`).
- Direct providers: OpenAI (`openai-provider.ts:12-14`, `OPENAI_API_KEY`, default `gpt-4o`), Anthropic
  (`anthropic-provider.ts:24-33`, `ANTHROPIC_API_KEY`, `ANTHROPIC_BASE_URL`), Google (`google-provider.ts:22-28`,
  **`GOOGLE_API_KEY`**, default `gemini-2.5-pro-preview-03-25` at `:43`), DeepSeek, Mistral. Tax OCR uses
  OpenAI directly (`src/lib/tax/documents/providers/openai-vision-provider.ts:189-200`).
- Model IDs: router IDs are AIML-style (`"anthropic/claude-4.5-sonnet"` `model-router.ts:66`) and are passed
  unchanged to the direct provider (`anthropic-provider.ts:47`). Anthropic IDs look like `claude-sonnet-5-5`;
  the fallback `claude-3-5-sonnet-20241022` was retired October 28, 2025 and Sonnet 4.5 on November 30, 2026
  (platform.claude.com/docs/en/about-claude/model-deprecations). A 404 is not retryable, so the router throws
  instead of falling back (INT-016).
- Anthropic `temperature` default 0.7 is always sent (`anthropic-provider.ts:49,71`); the deprecations page says
  sampling params were removed in API version `2026-10-21`. Which API version SDK 0.71.2 sends: unverified.
- Timeout/retry: SDK defaults only; router fallback provides cross-model retry. No per-call budget, no
  token/cost metering per user found in the provider layer. PII: `src/lib/aiml/sanitizer.ts` and
  `src/lib/security/input-validation.ts` exist; whether every provider call passes through them: unverified
  (the provider classes themselves do no redaction).

## 10. Stripe (checkout and webhooks only)

- Checkout: `src/app/api/payment/checkout/route.ts:7` (`withAuth`), priceId validated against
  `SUBSCRIPTION_PLANS` (`:26`), URLs from `NEXT_PUBLIC_APP_URL` (`:42-51`), customer idempotent per user
  (`ensureStripeCustomer`, `:55-58`), `checkout.sessions.create` without `idempotencyKey`
  (`src/lib/payment/stripe-service.ts:368`). Duplicate open sessions are harmless (unpaid sessions expire).
- Webhook: `src/app/api/payment/webhook/route.ts`, secret `STRIPE_WEBHOOK_SECRET` (`:18`), `constructEvent`
  (`stripe-service.ts:558`), dedupe via `isWebhookEventProcessed` (`:574`) then `markWebhookEventProcessed`
  after handling (`:621`, RPC `mark_webhook_event_processed`, table from
  `supabase/migrations/20260517000000_processed_webhook_events.sql`). Check-then-mark is not atomic: two
  concurrent deliveries of one event can both run handlers (P3 if handlers are idempotent; not verified per handler).
- Any handler error returns 400 (`webhook/route.ts:38-43`); Stripe retries any non-2xx, so retry still happens,
  but 400 hides transient vs permanent failure in dashboards.
- Secret: `STRIPE_SECRET_KEY` (`stripe-service.ts:77-83`). SDK default timeout/retries apply (stripe-node
  defaults 80 s, `maxNetworkRetries` 1 per its README; unverified this session).

## 11. Gap register

Rule from the brief: any integration missing retry + idempotency + timeout + observability is a gap.

| ID | Sev | System | Gap | Evidence | Fix |
|---|---|---|---|---|---|
| INT-001 | P1 | Plaid | Webhook URL registered with Plaid is `/api/financial/plaid/webhook`; the handler lives at `/webhooks`. Every webhook for new items 404s: no transaction updates, no ITEM_ERROR / PENDING_EXPIRATION flags. | `plaid-service.ts:256`, `hosted-link/route.ts:56` vs `webhooks/route.ts:2`, `PUBLIC_ROUTES.ts:34` | Correct the URL in both places from one constant; `/item/webhook/update` for existing sandbox items; test asserting the constant equals the route path |
| INT-002 | P1 | Plaid mobile | Hosted Link completion parses `public_token` from the redirect query. Plaid delivers it only via the `SESSION_FINISHED` webhook or `/link/token/get`; the redirect only signals completion. Mobile linking cannot complete. | `PlaidHostedLink.tsx:87-95`; plaid.com/docs/link/hosted-link/ | On redirect, call a new server route that runs `/link/token/get` for the stored link token and exchanges server-side; handle `LINK:SESSION_FINISHED` |
| INT-003 | P1 | Plaid | Raw client secrets accepted from the request body: investments POST takes `access_token` (`investments/route.ts:99`), income POST takes `access_tokens`, `user_token` and a caller-chosen `webhook` URL (`income/route.ts:144-176`). Access tokens are encrypted server-side and should never reach a client; a caller-chosen webhook is an outbound-request target. | lines cited | Resolve tokens server-side by `itemId` + `user.id` as GET handlers already do; webhook from config only |
| INT-004 | P0 | Plaid | Raw axios errors from the Plaid SDK are logged with `console.error(msg, error)`. AxiosError carries `config.headers` (`PLAID-CLIENT-ID`, `PLAID-SECRET`) and `config.data` (the `access_token`). Services rethrow unchanged. High confidence from axios error shape; not reproduced. | `plaid-client.ts:36-41`; `exchange-token/route.ts:36` and the other plaid route catch blocks; `plaid-liabilities-service.ts:109-111` | Map SDK errors to `{error_code, error_type, request_id, status}` at the service boundary; never log the error object; reproduce with a sandbox 400 and grep the log |
| INT-005 | P1 | Plaid | `transactionsGet` reads only the first page (default 100, `total_transactions` ignored) and uses the legacy API; Plaid says new integrations should use `/transactions/sync`. Webhook handler registers both legacy and `SYNC_UPDATES_AVAILABLE` codes but always re-pulls 30 days. Removed transactions are deleted only via the legacy webhook. | `plaid-service.ts:881-916`; plaid.com/docs/api/products/transactions/ | Move to `/transactions/sync` with a stored cursor per connection (new column + migration) |
| INT-006 | P1 | Plaid | No timeout, retry, 429 backoff or circuit breaker; generic 500s. | `plaid-client.ts:34-42` | axios `timeout`, bounded retry on 429/5xx with `Retry-After`, typed errors |
| INT-007 | P1 | Alpaca | Latent live path sends every user's live orders through one platform account (`ALPACA_API_KEY`, `paperTrading: false`). Alpaca's Trading API is for the key owner's own account; multi-user brokerage needs Alpaca Broker API and a broker-dealer arrangement (regulatory; unverified for this product). | `orders/route.ts:305-383` | Hard-disable live unless a per-user broker credential exists and a `LIVE_TRADING_ENABLED` flag is set; ADR on Broker API |
| INT-008 | P1 | Alpaca | No timeout, retry, 429 handling, circuit breaker or structured logging on REST; WS has no reconnect/heartbeat and swallows errors; socket opened per request on serverless. | `alpaca-broker.ts:147,576-602,605-650` | AbortSignal timeout, backoff on 429, WS only in the long-lived Fly.io service |
| INT-009 | P2 | Alpaca | Quote `last` set from the bid; live data uses SIP feed which needs a paid data plan. | `alpaca-broker.ts:606-608,626` | Use trade stream for last; feed from config |
| INT-010 | P2 | DriveWealth | Production base URL `https://api.drivewealth.io` does not match published `bo-api.drivewealth.net`. | `drivewealth-broker.ts:156-158` | Fix host; config-driven |
| INT-011 | P1 | DriveWealth | OCO emulated as two unlinked orders; both can fill (money). | `drivewealth-broker.ts:447-450` | Refuse OCO until linked-order support is confirmed in DriveWealth docs |
| INT-012 | P2 | DriveWealth | Webhook consumer unrouted, unsigned; no timeout/retry/429; env names in CLAUDE.md unused. | `drivewealth-webhook-consumer.ts`; grep | Route + signature check before enabling |
| INT-013 | P2 | Market data | ADR-0005 accepted but routes still use Alpha Vantage -> Polygon chain; Alpha Vantage free tier is too thin per the ADR. | `market-data-service.ts:683-686`; quote/quotes/historical routes | Execute FR-601 |
| INT-014 | P0 | Bureaus | FCRA permissible purpose and consent hard-coded true/`ACCOUNT_REVIEW` without a stored consent check; consumer-initiated pulls need the consumer's written instruction (FCRA §604(a)(2), 15 U.S.C. §1681b). | `credit-bureau-service.ts:612-613` | Require a persisted consent record id per pull; purpose from the consent |
| INT-015 | P1 | Bureaus | No timeout, retry, idempotency on dispute submit, circuit breaker; SSN column absent so pulls send empty SSN; endpoint paths unverified; no vendor contract evidence. | `equifax-client.ts:78,153`; `credit-bureau-service.ts:1211` | Owner decision on provider; then a typed client with timeout and `Idempotency-Key` on dispute submit |
| INT-016 | P1 | AI direct | Router passes AIML-style IDs to direct providers (invalid for Anthropic; retired fallbacks), and a 404 is non-retryable, so setting `ANTHROPIC_API_KEY` breaks Anthropic-routed tasks instead of falling back. | `model-router.ts:66,474`; `anthropic-provider.ts:47`; `registry.ts:63-64` | Per-provider ID map, validated at boot against each vendor's models list |
| INT-017 | P2 | AI direct | Google key env is `GOOGLE_API_KEY`; owner decision 2 names `GEMINI_API_KEY`. | `google-provider.ts:22-28`; `env-validation.ts:111` | Read `GEMINI_API_KEY` (alias the old name during migration) |
| INT-018 | P2 | AI | No per-call timeout budget, no token/cost metering, no structured logs; 13 importers bypass the router and its fallback. | `aiml-service.ts:71-74`; importer count by grep | Route all calls through the AgentRuntime port with metering |
| INT-019 | P3 | Stripe | Webhook dedupe is check-then-mark (non-atomic); handler errors return 400. | `stripe-service.ts:574,621`; `webhook/route.ts:38-43` | Insert-first claim (`INSERT ... ON CONFLICT DO NOTHING RETURNING`), 500 on transient errors |
| INT-020 | P2 | All | No real-sandbox integration test for any vendor; no error tracker (Sentry commented out). | section 2 | Sandbox suite gated on Doppler-provided sandbox keys, run nightly not per-commit |
| INT-021 | P2 | Plaid | `PLAID_ENV=development` resolves to `undefined` basePath; 41.3.0 has no `development` environment. | `plaid-client.ts:17-18`; `node_modules/plaid/dist/configuration.js:17-20` | Reject unknown values at boot |
| INT-022 | P2 | Plaid | Liabilities, investments, income: API only, no tables, no UI, products not requested at Link. Income uses `/income/verification/*`; current Plaid Income docs list `/credit/*` endpoints instead (deprecation status of the legacy ones unverified). | section 3.2; plaid.com/docs/api/products/income/ | Decide which products the dogfood needs; add `additional_consented_products`, tables, screens |
| INT-023 | P3 | Plaid | Exchange is not idempotent and syncs inline; a sync failure after token storage returns 500 though the item is linked, and a retry links a duplicate item. | `exchange-token/route.ts:24-31` | Unique `(provider,item_id)`; sync async after 200 |
| INT-024 | P2 | Plaid | Hosted-link accepts any `redirectUri` from the body and still takes `userId` from the body. | `hosted-link/route.ts:27-46` | Allowlist redirect; drop `userId` from the body |

Counts: P0 2, P1 10, P2 9, P3 3.

## 12. Not verified in this review

- No vendor sandbox call was made; INT-001, INT-002, INT-004 and INT-016 are source-reading conclusions.
- Alpaca `client_order_id` uniqueness semantics, DriveWealth `refID` dedupe, bureau endpoint paths, @google/genai
  default timeout, stripe-node default retries, and the Anthropic API version sent by SDK 0.71.2.
- Whether every AI call site passes through `src/lib/aiml/sanitizer.ts`.
