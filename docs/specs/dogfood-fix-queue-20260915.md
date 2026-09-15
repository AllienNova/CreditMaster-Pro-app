# Dogfood fix queue — 2026-09-15

Working queue for the current dogfood pass. Written so the work survives a
context reset: every entry names the evidence, the cause, and the intended fix.

Status key: **OPEN** not started · **READY** researched, fix decided · **DONE** fixed and re-measured.

---

## 1. Horizontal overflow

### How the findings are produced

`scripts/dogfood-sweep.mjs` measures every route at 390 / 768 / 1440 px, and
confirms any hit with a fresh load at that width (a resize alone can report a
scroll a real user never sees). The detector took three rounds to become
trustworthy, and each round was a case of it lying in a different way:

1. **Fixed subtrees.** A closed off-canvas nav drawer, parked off-screen at
   `left:390` and 320px wide, was reported as `+320px` while the document
   actually scrolled 37px. `position: fixed` is out of flow and contributes
   nothing to `scrollWidth`.
2. **`body` was never scanned**, and the deliberate-scroller exclusion had no
   floor, so `overflow-x` on the root swallowed the entire offender list.
3. **Content overflow.** `getBoundingClientRect()` returns the border box, not
   how far content inside it paints. Tailwind's `grid-cols-3` emits
   `repeat(3, minmax(0,1fr))`, which pins a track and lets a `text-5xl` figure
   spill. On `/credit`: `clientWidth 93`, `scrollWidth 182`.

The detector now reports box → content → scroller, most actionable first, and
carries 11 browser self-tests that run on every sweep, not only under
`--selftest`. **Any finding with no named cause is a detector bug, not a
tolerable result.**

### Findings from routes 1–150 (pre-sharding run)

Superseded in part by the sharded run in progress, which names the ones that
previously reported a bare number.

| Route | Width | Scroll | Named offender |
|---|---|---|---|
| `/credit-builder/freeze` | 390 | +234 | `div.text-right` |
| `/credit-builder/debt-strategy` | 390 | +185 | `div.space-y-6` |
| `/disputes/wizard` | 390 / 768 | +179 / +50 | (unnamed) |
| `/investments/performance` | 390 | +118 | `div.flex.gap-1.bg-gray-100` |
| `/financial/reports` | 390 / 768 | +96 / +43 | `div.flex.items-center.gap-2` |
| `/investments/analytics` | 390 | +81 | `div.flex.items-center.gap-4` |
| `/investments/comprehensive-analysis` | 390 | +76 | (unnamed) |
| `/loans` | 390 | +74 | (unnamed) |
| `/disputes` | 390 | +71 | `a.px-6.py-2.bg-blue-600` |
| `/credit` | 390 | +65 | `div.text-5xl…` (content) |
| `/credit-builder/utilization` | 390 | +64 | `div` |
| `/dashboard/settings` | 390 | +50 | `button.px-4.py-2.rounded-lg` |
| `/financial/coach/recommendations` | 390 | +50 | (unnamed) |
| `/insights/weekly-summary` | 390 | +49 | (unnamed) |
| `/billing/subscription` | 768 | +30 | `span.text-base.font-normal…` |
| `/budgeting/subscriptions` | 390 | +23 | `div` |
| `/credit-builder/loan` | 390 | +21 | `button.px-4.py-2.rounded-lg` |
| `/credit-builder/age` | 768 | +18 | `div.text-4xl…` (content) |
| `/credit-repair` | 390 | +16 | `button.ml-4.px-4.py-2` |
| `/budgeting/zero-based` | 390 | +14 | `div.flex.items-center` |
| `/financial/coach/budget` | 390 | +9 | `div.flex.items-center.gap-3` |
| `/financial/smart-budget` | 390 | +9 | `div.flex.items-center.gap-3` |
| `/financial-intelligence/smart-budget-enhanced` | 390 | +9 | `div.flex.items-center.gap-3` |
| `/investments/signals` | 390 | +5 | `div.flex.items-center.gap-4` |

### Categories, and the fix for each

**A. Header action row that does not wrap** — `button.px-4.py-2.rounded-lg`,
`a.px-6.py-2.bg-blue-600`, `button.ml-4.px-4.py-2`.
`/credit-builder/loan`, `/dashboard/settings`, `/disputes`, `/credit-repair`.
Fix: `flex-wrap` on the row plus `gap-*`, so actions stack at 390px rather than
running off the edge. The same fix already landed on `/tax` and `/trading`.

**B. Flex row whose content cannot shrink** — `div.flex.items-center.gap-N`.
`/financial/reports`, `/investments/analytics`, `/investments/signals`,
`/financial/coach/budget`, `/financial/smart-budget`,
`/financial-intelligence/smart-budget-enhanced`, `/budgeting/zero-based`.
Fix: `min-w-0` on the flex child. A flex item defaults to `min-width: auto`,
which refuses to shrink below content size; without `min-w-0` neither wrapping
nor truncation can take effect. This is the single most common cause in the set.

**C. Stat grid whose breakpoint is too early for the figure inside** — content
overflow. `/credit`, `/credit-builder/age`, `/credit-builder/utilization`.
Measured on `/credit`: container `max-w-[980px] px-6` gives 342px at a 390px
viewport; `gap-8` twice leaves 278px over three tracks, so each track is 93px,
while `text-5xl` "70-95%" needs 182px.
Fix: move the multi-column breakpoint up until the figure fits.
- `/credit` line 258: `grid grid-cols-3` → `grid grid-cols-1 md:grid-cols-3`.
  At md the track is 219px against 182px of content. This also matches the
  file's own convention 40 lines later (`grid md:grid-cols-3`, line 298).
- `/credit-builder/age` line 179 and `/credit-builder/utilization` line 169 are
  already `grid-cols-1 md:grid-cols-3`, and fail *at* 768px: the track is 224px
  against 266px of content. `md:` → `lg:` gives 304px. 

**D. Tab / segmented control** — `/investments/performance` (+118),
`div.flex.gap-1.bg-gray-100`. Fix: `min-w-0` on the container plus
`overflow-x-auto` on the strip, which the detector treats as deliberate and
will stop reporting.

**E. Not yet categorised** — the five routes reporting a bare number above. The
sharded run names these; do not guess at them before it lands.

### A note on what was deliberately *not* built

No shared `StatGrid` primitive. `src/components/ui/` has no stat component, and
introducing one would mean migrating ~17 screens and re-dogfooding every one of
them to catch the visual regressions that migration would cause. The defect
here is a Tailwind class choice per site, not missing logic, and repeated class
strings are idiomatic. The sweep is already the mechanical guard against
recurrence, so a lint rule would be redundant machinery.

---

## 2. Routes that invent financial data

Seven remain in `scripts/mocks-baseline.json` under `constantRoutes`. The
baseline is **shrink-only**: entries may be removed as they are fixed, and
nothing new may join. It exists so the widened detector stays switched on while
these are worked off, not because any entry is acceptable.

### `disputes/ai-strategy` — READY (ranked worst, do first)

`src/app/api/financial/disputes/ai-strategy/route.ts`, 279 lines, **zero data
access**. `_user` is unused. Every user receives the same invented items —
"Capital One - 30-day late payment from 18 months ago", `successProbability:
78`, "Medical collection - $450 from 2 years ago", `successProbability: 85`.
A fabricated success probability about a legal process is the worst item in the
set.

The fix is available and invents nothing. `AIDisputeAnalyzer.analyzeItems()`
already exists (`src/lib/credit-repair/ai-dispute-analyzer.ts:274`) with a
dispute-reason database carrying real FCRA citations, and its output maps onto
the route's response shape:

| Route field | Analyzer source |
|---|---|
| `successProbability` | `strategies[].confidenceScore` |
| `estimatedImpact` | `strategies[].estimatedImpact.scoreIncrease` |
| `recommendedStrategy` | `strategies[].primaryReason.description` |
| `timeline` | `strategies[].primaryReason.timeToResolve` |
| `overallSuccessScore` | `overallImpact.successProbability` |

Input comes from `public.credit_accounts`, which is live and carries
`creditor_name`, `payment_status`, `payment_history`, `balance`,
`credit_limit`, `opened_date`, `account_type`.

Two real gaps, to handle rather than paper over:
- **No `bureau` column** on `credit_accounts`; it hangs off `report_id`. Either
  join the parent report or drop `bureau` from the response rather than
  defaulting it to `"all"`, which would be another invented value.
- **`isNegative` is not stored** and must be derived from `payment_status`.
  That derivation is a decision worth stating explicitly in code.

**`credit_accounts` currently has 0 rows.** Fixing the route without seeding it
trades "shows fabricated data" for "shows an empty state", which is honest but
leaves the mapping unexercised and unverified. The change therefore includes
seeding the verification user so the populated path is actually dogfooded.

### The other six — OPEN

`bills/optimizations`, `credit/ai-insights`, `credit-builder/ai-roadmap`,
`credit-repair/ai-strategy`, `goals/optimizations`, `investments/ai-insights`.
`investments/ai-insights` is next after disputes.

---

## 3. `/api/credit-builder/identity-alerts` — READY

`src/app/credit-builder/freeze/page.tsx:141` fetches a route nobody
implemented. `/api/credit-monitoring/alerts` already serves exactly this, backed
by the real `credit_alerts` table, and its `AlertType` union already contains
`fraud_alert` and `identity_theft`.

Re-pointing alone would swap a 404 for a **silent empty list**, which is worse:
the screen would look fine and show nothing. Five of seven fields disagree.

| Screen `IdentityAlert` | Server `CreditAlert` |
|---|---|
| `description` | `message` |
| `timestamp` | `createdAt` |
| `resolved` | `read` |
| `severity: low\|medium\|high` | adds `critical` |
| `type: hard_inquiry \| new_account \| address_change \| suspicious_activity` | `AlertType`, 10 values |
| `bureau: string` | `bureau?: Bureau` |

So this needs the project's Zod-at-boundary adapter, the same shape as
`spending-analysis-view.ts` and `coach-dashboard-view.ts`. Decisions to make
explicit in that adapter:

- `resolved ← read`. There is no `resolved` column; "the user has seen it" is
  the only signal that exists. Map it and say so, rather than inventing a field.
- `critical → high`, since the screen's union has no `critical`.
- `fraud_alert` and `identity_theft` → `suspicious_activity`; `new_inquiry` →
  `hard_inquiry`; `new_account` and `address_change` pass through.
- Request only those five types. `getAlerts` filters on
  `unreadOnly | limit | severity` but **not `type`**, so add a `type` option —
  an `.in("type", types)` on a query that already exists. Fetching everything
  and filtering client-side would ship the user's whole alert history to a
  screen that wants five categories.
- The endpoint is `withPermission("credit:alerts")`, so a lower tier gets a
  **403**. The screen currently does `if (response.ok)` and silently leaves the
  list empty, which renders a tier block as a clean "no alerts" all-clear.
  Distinguish entitled-but-empty from not-entitled from failed.

---

## 4. Infrastructure finding: why two sweeps were killed

`next dev` compiles each route on demand and retains it, so the server's heap
grows with every route the sweep visits. **Measured: 3,953 MB resident after 32
routes, roughly 123 MB per route**, reaching 5.4 GB by route 46 with swap 81%
full. Two full sweeps were killed by the OS partway through.

The first diagnosis — Chromium accumulation — was **wrong**, and the context
recycling added in response to it does not help, because the memory is not in
the browser. Sharding the sweep (`--skip N --limit M`) with a fresh server per
shard is what bounds it.

The durable fix is to dogfood a **production build**, which serves prebuilt
routes and does not grow. That is deferred rather than refused: it changes what
the runtime provenance guard signs, so it is its own piece of work.
