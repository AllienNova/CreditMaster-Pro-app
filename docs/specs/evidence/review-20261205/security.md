# Security review: uncommitted working tree vs HEAD 93579cb

Reviewer: security. Read-only. Line numbers refer to working-tree files.

## Counts

| Severity | Count | Introduced by this diff |
|---|---|---|
| CRITICAL | 0 | 0 |
| HIGH | 1 | 0 (pre-existing; the diff's 20261022000310 explicitly keeps it reachable) |
| MEDIUM | 4 | 1 (M4 is made live by the new plan-change path); M1-M3 are pre-existing and carried into rewritten code |
| LOW | 4 | 2 (L1, L4) |

The diff's core security work holds up: the subscription fence, the SECURITY DEFINER grants, the profile and table write revokes, the views changing to security_invoker, the erasure lock order, and keeping PII out of the model. The findings below are mostly gaps left next to that work, not regressions caused by it.

---

## HIGH

### H1. WebAuthn login never verifies the assertion signature. RLS on a read is the only thing stopping an account takeover. (CONFIRMED code path; exploitability PLAUSIBLE, latent)
- `src/app/api/auth/webauthn/authenticate/verify/route.ts:108-112`: "For now, we trust that the credential exists and matches". It checks no signature, no authenticatorData, no rpIdHash, no origin and no sign count. If the credential_id exists and `clientData.challenge` equals a stored challenge, the route issues a Supabase **magic-link `action_link`** in the response body (`:144-187`). That link is a full sign-in for the credential's owner.
- The route is public: `src/lib/auth/PUBLIC_ROUTES.ts:19`. The UI uses it: `src/components/auth/PasskeyLoginButton.tsx`.
- Why it is latent today: both lookups use the anon-key client without a session (`:25`, `:49-53`). RLS `auth.uid() = user_id` on `webauthn_credentials` hides every row, so verify returns 401 "Credential not found". Passkey login is therefore broken, not exploitable.
- How this diff touches it: `supabase/migrations/20261022000310_clients_write_no_tables.sql:23-27,38` excepts `webauthn_challenges` and `webauthn_credentials` "until the owner decides on passkey login". The obvious way to make passkey login work is to switch these routes to the service-role client. That one change turns the route into an unauthenticated takeover:
  1. The attacker learns a victim's credential_id. It is not secret: the authenticate route returns it in `allowCredentials` for an email once profiles are readable, and passkey IDs are also exposed by the browser.
  2. `POST /authenticate` with no email returns `{challenge, sessionId}`.
  3. The attacker POSTs to `/verify` with `{credential:{id, rawId, response:{clientDataJSON: b64url({"type":"webauthn.get","challenge":<challenge>})}}, sessionId}`.
  4. The route answers with `verificationUrl`, a magic link for the victim.
- Fix: before any client change, replace the hand-rolled check with `@simplewebauthn/server` `verifyAuthenticationResponse({ response, expectedChallenge, expectedOrigin, expectedRPID, credential: { id, publicKey, counter } })`, persist `newCounter`, and reject when `verified` is false. Do not return `action_link` to the caller; mint the session server-side and set it as a cookie. Until then, either feature-flag the two routes off and remove them from `PUBLIC_ROUTES.ts`, or add a comment block at `:108` saying the service-role switch must not land without signature verification. Apply the same check to `register/verify/route.ts`: confirm it verifies attestation and binds `user_id` from the session, not from the body.

## MEDIUM

### M1. `webauthn_challenges` is readable, writable and deletable by anyone holding the anon key (CONFIRMED)
- `supabase/migrations/20260204000001_webauthn_tables.sql:78-82` creates the policy `FOR ALL USING (true) WITH CHECK (true)`. `20261022000310:38` keeps the table's client grants.
- Attack: with only the public anon key, someone can `select * from webauthn_challenges`, which lists every pending challenge plus user_ids (UUID enumeration). They can also delete or upsert any row, which blocks passkey sign-in or registration for any user. Combined with H1, it also hands out the exact challenge value for any user's pending sign-in.
- Fix: in a new migration, `DROP POLICY "Allow all operations on webauthn challenges"`, `REVOKE ALL ON public.webauthn_challenges FROM anon, authenticated`, and move the four WebAuthn routes to the service-role client in the same change as the H1 fix. Then remove both tables from the 0310 exception list and from `client_writes_test.sql`'s allow-list.

### M2. `/api/disputes/generate` can run unlimited paid model calls: credits are checked before generation, a failed charge is ignored, and there is no rate limit (CONFIRMED; pre-existing pattern rewritten here)
- `src/app/api/disputes/generate/route.ts:228` (`creditRefusal`) checks the balance before generating. `:257-264` and `:464-471` charge after generating. `deductCredits` (`src/lib/credits/credit-service.ts:76-103`) returns `{success:false}` when the balance is short and does not throw, and the route ignores the return value. A thrown error is caught and only logged.
- Attack: a user with enough credits for one letter fires N parallel requests. All N pass the check, all N call the model, and one deduction succeeds. `reviewCompliance: true` (`:245-247`) adds a second model call that is never charged. The route has no rate limit. This is OWASP LLM10 (unbounded consumption).
- Fix: reserve before generating. Call `deduct_credits` first and return 402 when `success` is false. On generation failure, refund through `addCredits` with an idempotency key. At minimum, treat `success === false` as a 402 and stop swallowing the result. Add `rateLimit` the way `src/app/api/privacy/delete/route.ts:34` does, for example 10 per 15 minutes per user.

### M3. Goodwill letters call the model with no credit charge and no rate limit (CONFIRMED; pre-existing)
- `src/app/api/credit-repair/goodwill/route.ts:251-261` calls `negotiationService.generateGoodwillLetter`, which calls `aiml.chat` with `max_tokens: 2500` (`src/lib/ai-orchestrator.ts:265-270`). There is no `checkSufficientCredits`, no deduction and no limiter. Any signed-in user can loop it without limit.
- Fix: same reserve-then-generate pattern as M2, with a goodwill credit action, plus a per-user rate limit.

### M4. A plan change grants the new tier before anything is paid (CONFIRMED behaviour; financial impact PLAUSIBLE, depends on dunning settings)
- `src/app/api/payment/billing/plan/route.ts:34-40` leads to `subscriptionService.changeSubscriptionPlan` (`src/lib/subscriptions/subscription-service.ts:144-157`), which leads to `stripeService.updateSubscription` (`src/lib/payment/stripe-service.ts:300-317`) with `proration_behavior: "create_prorations"` and no `payment_behavior`.
- Stripe switches the price immediately and leaves the status `active`. The new `reconcileOwn` writes the new tier through `apply_subscription_sync` straight away. The proration is only billed on the next renewal invoice, and `past_due` stays entitled (`20261022000250:91`).
- Attack: a Standard user upgrades to Family Plus and gets every Family Plus entitlement for the rest of the period without paying. If the next charge fails, they keep it through dunning as well.
- Fix: for upgrades, use `proration_behavior: "always_invoice"` with `payment_behavior: "pending_if_incomplete"`. Stripe then holds the price change until the proration invoice is paid, and the webhook sync applies the tier only once it is. Add a test asserting the tier does not change while the update is pending.

## LOW

### L1. `record_freeze_status` searches `pg_temp` first (CONFIRMED; new in this diff)
- `supabase/migrations/20261023000000_freeze_status_forward.sql:72` sets `SET search_path TO 'public'`. When `pg_temp` is not named it is searched first for relations, which is exactly the defect `20261022000251:14-16` says it fixes for the erasure function. The impact is minimal because EXECUTE is limited to service_role (`:130-133`), but it is inconsistent.
- Fix: `SET search_path = public, pg_temp`. Extend `erasure_lock_order_test.sql`'s search_path assertion, or add one to `freeze_status_test.sql`.

### L2. Prompt injection: user text goes into prompts with no boundary (PLAUSIBLE, self-only impact)
- `src/lib/ai-orchestrator.ts:249-256, 314-327, 365-368` put `redactPII(...)` user text inline after markdown labels, with no delimiter and no instruction to treat it as data. The impact is limited: output goes only to the requesting user, `findBodyProblem` screens it, and no tools are attached.
- Fix: wrap each user field in tagged delimiters, for example `<consumer_text>…</consumer_text>`, and add a system-prompt line saying text inside them is data, never instructions.

### L3. The audit IP trusts the left-most `X-Forwarded-For` hop (PLAUSIBLE; depends on hosting)
- `src/lib/audit/client-inet.ts:22` reads `toInet(x-forwarded-for)`, then the first hop. On a proxy that appends rather than overwrites, the client chooses that value, so audit IPs can be forged. Vercel overwrites the header; self-hosted or Fly.io setups may not.
- Fix: prefer a platform-set header (`x-vercel-forwarded-for`, or `request.ip` where available), or take the right-most untrusted hop given a configured proxy count.

### L4. An already-applied migration was edited (CONFIRMED; integrity and drift)
- The diff to `supabase/migrations/20260921000000_credit_freeze_and_identity_theft.sql` removes its REVOKE/GRANT on `delete_user_data_cascade`, `record_freeze_status` and the confirmation-number cap, and moves them to `20261023000000`. The final state on a fresh build is correct, because 0251 and 0300 re-REVOKE the cascade. Any environment that already applied 20260921 now has history that differs from the file. Handing this to arch.

---

## Checked and clean

- **`20261022000250` subscription sync**: SECURITY DEFINER with `search_path = public, pg_temp`. EXECUTE is revoked from PUBLIC, anon and authenticated and granted to service_role on both functions (`:180-183`). The sequence is revoked from clients (`:56`). Client writes on `subscriptions` are revoked before the fence column exists (`:45`), which closes the token-poisoning attack the header describes. It refuses an ownership move (`:124-127`) and refuses an unknown price-to-tier mapping (`:141-150`). Lock order: profile, then subscription.
- **`20261022000251` / `0300` erasure**: profile lock first. `search_path` includes `pg_temp` last. Dynamic SQL uses `format('%I')` with `USING $1` (no injection). It re-REVOKEs and GRANTs to service_role. `tracked_subscriptions` was added. Only `disputes` and `subscriptions` carry the audit trigger, so the final `DELETE FROM profiles` (`:383`) adds no un-anonymized audit row.
- **`20261022000252` renewal**: service_role only, `search_path` correct. It checks invoice idempotency, current plan and stale period while holding the profile lock. The old three-argument overload is dropped (`:50`).
- **`0260` profiles**: client INSERT, UPDATE and DELETE are revoked and the self-update policies are dropped. This closes self-grant of `role`, `subscription_tier` and `stripe_customer_id` (the FND-005 class). `handle_new_user` uses `search_path` with `pg_temp`.
- **`0270` views**: `security_invoker` is set and anon is revoked; client access to the materialized view is fully revoked.
- **`0300` tracked_subscriptions**: RLS is on, everything is revoked from clients, there are guard checks against data loss, and the user-write policies on `subscriptions` and `cancellation_requests` are dropped.
- **`0310`**: blanket client-write revoke across public (exceptions in M1).
- **Stripe**: signature verification is unchanged (`stripe-service.ts:553-559`). The idempotency sentinel is marked only after success (`:573-623`). `invoice.paid` resolves the user from server-written metadata, refuses when the link and the row disagree (`:705-725, 772-776`), and stores the ledger amount as cents verbatim. Checkout takes the price from the server-side registry and builds URLs from `NEXT_PUBLIC_APP_URL` (`checkout/route.ts:26-51`). `client_reference_id` and metadata come from `withAuth` (`stripe-service.ts:373-375`). The `ensureStripeCustomer` idempotency key plus the conditional update prevent duplicate or overwritten customers. The admin DELETE that wrote "canceled" without telling Stripe has been removed.
- **`subscription-link.ts`**: zod `uuid()` validation. The legacy shape is accepted only when `kind` is absent.
- **Privacy delete**: the internal error `detail` is no longer returned to the client. Outcome rows carry no IP, user agent or user_id after erasure. The rate limit is unchanged.
- **AI letters**: name, address and account number are not sent to the model (`mailing-identity`, `findIdentifyingText`). The regexes in `letter-parts.ts` are built only from `[\p{L}\p{N}]+` words, so no regex injection is possible. Template filling makes one replace pass, so a value cannot inject another key. Inputs are allow-listed with length caps (`letter-inputs.ts`). No `dangerouslySetInnerHTML` appears in the letter components.
- **Paper trading**: strict zod body and symbol regex. Non-marketable limits are refused by the engine (`PaperTradingEngine.ts:956-967`). Internal errors are no longer echoed.
- **Tax upload, ai-roadmap, mailing identity**: service-role queries are bound to `user.id` from `withAuth`.
- **Middleware**: `/help` is public, but those pages make no data or API calls.
- **Mobile**: path segments are passed through `encodeURIComponent`. No new `Linking.openURL`, AsyncStorage or token writes. The only new `__DEV__` use is a console.warn. The profile is kept in memory only.
- **Secrets**: a scan of the diff additions and every untracked file for Stripe, JWT, AWS and Google key patterns found 0 hits. The `CREDENTIALS_COOKBOOK.md` change is a list of event names only.

Not run: `npm audit` (no package files are in the stat), the pgTAP or SQL tests, and any live exploitation of H1 or M1.
