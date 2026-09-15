# Prior-art note — the five 404 routes behind two credit-builder screens

Required by ADR-0015 D-research before any of these is built. Checked the
concept *and its synonyms*, the import graph, the live schema, and both
platforms.

## Verdict: they are three different situations, not five missing routes

### 1. `/api/credit-builder/identity-alerts` — DO NOT BUILD. Re-point.

`/api/credit-monitoring/alerts` already exists and serves exactly this:

- backed by `creditMonitoringService.getAlerts()` (`credit-monitoring-service.ts:354`)
- reads the real `credit_alerts` table — `id, user_id, type, bureau, title,
  message, severity, read, data, created_at`
- has its own route test, and five sibling routes under `/api/credit-monitoring/`
- its `AlertType` union already contains **`fraud_alert`** and
  **`identity_theft`** — the exact two the freeze screen wants

This is the "built but wired to the wrong name" pattern this repo has hit
repeatedly. The screen calls a name nobody implemented while the working
endpoint sits one directory over.

**Two small mismatches to handle in the change, not to paper over:**

- The endpoint answers `{ success, data: alerts }`. The screen reads
  `data.alerts`. Re-pointing without fixing that swaps a 404 for a silent
  empty list, which is worse — the screen would look fine and show nothing.
- `getAlerts` filters on `unreadOnly | limit | severity` but **not `type`**.
  Fetching every alert and filtering client-side would ship the user's whole
  alert history to a screen that wants two categories. Add a `type` option to
  the service — it is a `.in("type", types)` on a query that already exists.

### 2. `/api/credit-builder/freeze-status`, `/freeze-history` — GENUINELY UNBUILT

Searched `freeze`, `credit_freeze`, `securityFreeze`, `freezeStatus` across
`src/lib`, `src/app/api` and `supabase/migrations`. Every hit is unrelated —
trading position freezes, subscription cancellation, dispute letter templates.
**No service, no table, no migration.** The live schema has no table matching
`%freeze%`.

This is not schema recovery; it is a feature that does not exist. And it is not
a small one: a credit freeze is placed *with the three bureaus*, so the data
model depends on a product decision nobody has made —

- **Manual tracking**: the user freezes at each bureau themselves and records
  status + PIN here. Cheap, honest, needs a table and PIN handling (a freeze
  PIN is a credential; it belongs encrypted, not in a `text` column).
- **Bureau API**: real integration with Equifax/Experian/TransUnion. There are
  `bureau_connections` and `equifax-client.ts` / `transunion-client.ts` in the
  tree already, so the groundwork exists — but placing a freeze is a different
  entitlement from pulling a report.

**Needs an owner decision before a line is written.** Building the manual model
now and the API model later means building it twice.

Note the screen currently keeps freeze state in local component state
(`updateBureauStatus` mutates `setBureaus`), so today it forgets everything on
reload regardless of the 404s.

### 3. `/api/credit-builder/identity-theft/accounts`, `/documents` — PARTIAL

No `identity_theft_*` table exists. But the adjacent infrastructure does:

- `bureau_disputes` — reporting a fraudulent account *is* a dispute; this is
  the closest existing model
- the `documents` table and its routes are live and seeded, so the documents
  half is plausibly a filtered view over documents already stored
- `dispute-service.ts` and `DisputeLetterGenerator.ts` exist

So the accounts half is likely a specialised dispute rather than a new domain,
and the documents half may need no new storage at all. Confirm by reading
`bureau_disputes` columns and the dispute flow before choosing.

## What I am doing now versus recording

**Doing:** #1, the re-point, including the response-shape fix and the `type`
filter. It removes a 404, makes a screen work, and invents nothing.

**Recording:** #2 and #3. Building a credit-freeze data model or an
identity-theft domain on my own judgement would be inventing product under the
cover of a bug fix, which is the thing this note exists to prevent.
