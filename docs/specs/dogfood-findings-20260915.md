# Dogfood sweep findings — 2026-09-15

First authenticated sweep of every web route against a live local stack:
Supabase on 127.0.0.1:54421 built from a clean replay of 110 migrations, app on
127.0.0.1:3100, signed in as the seeded fixture user in a real Chromium.

**204 routes · 196 seen · 192 arrived · 0 UNMEASURED · 8 with findings.**

Zero unmeasured rows is the condition ADR-0015's launch bar sets for the web
sweep. It is met here for the first time.

## What the sweep could not run until it was fixed

The sweep aborted at sign-in with `LOGIN FAILED` against credentials that
return HTTP 200 from the password grant when called directly. Cause: it filled
the form as soon as `input[type="password"]` became *visible*, which is before
React hydrates. Measured — values read back as
`{email:"dogios@fynvita.test", password:43}` immediately and `{email:"", password:0}`
three seconds later, because hydration mounts the controlled inputs from empty
state and overwrites the DOM. The submit then sent an empty form and hit the
"Please fill in all fields" branch.

Its `button:has-text("Sign In")` selector was a second trap: for the first
second the submit button reads `"Signing in..."` and is disabled, because
`useAuth` starts `loading: true`. The selector matches zero buttons in exactly
the window it has to survive.

Fixed by waiting for `button[type="submit"]:not([disabled])` — a readiness
signal driven by the session check, strictly after hydration — and asserting
the values survived the fill before submitting.

## Findings

### 1. Two screens had never rendered — CONFIRMED, FIXED

Both crashed on every load for every user, and both were green in Jest because
the test mock described a response shape the endpoint has never produced.

| Screen | Thrown | Cause |
|---|---|---|
| `/financial/spending` | `Cannot read properties of undefined (reading 'slice')` | reads `data.byCategory`; endpoint sends `topCategories`. Also reads `data.byMonth`, which that endpoint never returns. |
| `/financial/coach` | `Cannot read properties of undefined (reading 'healthScore')` | reads `dashboardData.snapshot.healthScore`; endpoint returned `healthScore` at the top level with no `snapshot` key. |

Neither endpoint was at fault. `/dashboard/spending` consumes the same spending
response using its real field names and renders correctly, and the coach
endpoint is a real implementation composing three services that mobile also
consumes. In both cases the *screen* had drifted, and its locally-declared
interface made TypeScript assert fields that were never present.

Fixed with a validated adapter per screen — `spending-analysis-view.ts` and
`coach-dashboard-view.ts` — so the contract is checked once at the boundary
instead of being assumed across the render tree. The coach endpoint gained
`snapshot` additively, built from context it had already loaded, so the mobile
consumer is unaffected.

Both test mocks now mirror the server interfaces exactly. That drift is what
let 18,369 passing tests coexist with two screens that could not render.

### 2. Baby Steps and Action Plans have no backend — OPEN, product decision

`AIFinancialCoach` renders both sections. No endpoint produces either, and
their content ("Dave Ramsey baby steps", action-plan steps and timeframes) is a
product decision, not a defect to fix in passing. Both now map to empty arrays
and their sections are hidden rather than rendering a permanently empty
heading. The "Ask Your Coach" control moved to the recommendations header so
hiding Action Plans does not strand the only trigger for the ask dialog.

**Needs an owner decision:** build the capability, or withdraw the sections.

### 3. Five API routes return 404 — OPEN

Two screens call endpoints that do not exist:

- `/credit-builder/freeze` → `/api/credit-builder/freeze-status`,
  `/api/credit-builder/identity-alerts`, `/api/credit-builder/freeze-history`
- `/credit-builder/identity-theft` → `/api/credit-builder/identity-theft/accounts`,
  `/api/credit-builder/identity-theft/documents`

Both screens render — they degrade to empty rather than throwing — but no data
can ever load. Research is required before building: this repo has a documented
history of the same capability existing under a different name.

### 4. Document preview is blocked by our own CSP — OPEN

`/documents/[id]` frames an S3 URL and the browser refuses:

> Framing 'https://fynvita-documents.s3.us-east-1.amazonaws.com/' violates the
> following Content Security Policy directive: "frame-src 'self'
> https://js.stripe.com https://cdn.plaid.com"

The preview cannot work as built. Widening `frame-src` to an S3 bucket is a
security decision, not a config tweak — a signed-URL fetch rendered in-app is
the safer shape. **Needs a decision before it is changed.**

### 5. Push notifications unconfigurable — OPEN, operator-owned

`/settings/notifications` → `/api/notifications/push/vapid-key` returns 503
`"VAPID public key not configured"`. The route reports the missing
configuration correctly; the key itself is an operator-provided credential, in
the same class as ADR-0015's open input #1.

### 6. `net::ERR_ABORTED` on the budgets call — OPEN, low

`/credit-builder/budget` and `/financial/budget` abort
`/api/financial/budgets?activeOnly=true`. The endpoint answers 200 when called
directly, so this is most likely a StrictMode double-effect cancelling the
first request in development. Not reproduced against a production build yet,
and not treated as a defect until it is.

### 7. Twelve admin routes did not arrive — NOT A DEFECT

All twelve redirect to `/dashboard?error=unauthorized`. The fixture user is not
an admin, so this is the guard working. Measuring admin screens requires an
admin fixture identity, which the seed does not yet create.

## Limits of this sweep

- Web only. The mobile sweep has not been run against this stack.
- One viewport (1440×900). Layout overflow at narrower widths is not covered —
  the sweep records errors and rendering, not geometry.
- One identity. Admin screens and cross-user behaviour are out of scope here
  and belong to M1b.
- Four domains are seeded (disputes, documents, goals, strategies). Screens
  backed by the other domains rendered their empty state, which is a weaker
  signal than rendering real rows.
