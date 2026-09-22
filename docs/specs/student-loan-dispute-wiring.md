# Student-loan dispute generation is unreachable

Found by `npm run audit:response-envelope` on 2026-09-21, then confirmed by
reading both sides. Recorded rather than fixed in place: the fix is a flow,
not a wiring correction, and the flow needs product decisions this session
should not make alone.

## What is broken

`/disputes/student-loans?loan=<id>` renders "Failed to fetch dispute
strategies" on every visit. Two independent defects, either of which alone
would be enough:

**1. The request cannot succeed.** The page sends

```ts
body: JSON.stringify({ loan_id: loanId })
```

`src/app/api/disputes/generate-student-loan/route.ts:20` destructures
`{ loan, error_type, evidence }` and returns 400 unless both `loan` and
`error_type` are present. `loan_id` is not read anywhere in the route. Every
call is a 400, so `response.ok` is false and the page throws immediately.

**2. The response key does not exist.** Had the request succeeded, the page
reads `data.strategies` (`page.tsx:47`) while the route answers
`{ success, dispute, timestamp }` — one dispute object, not a list. Lines
47-50 are unreachable dead code today; they would produce an empty list the
moment the request was fixed.

## Why it is not a one-line fix

The route does not search for anything. It takes a `loan` object, one
`error_type`, and optional `evidence`, and generates a single dispute letter
via `advancedDisputeEngine.generateStudentLoanDispute`. The page's model is a
*list of candidate strategies to choose between*, which nothing produces.

Closing the gap means deciding which of these the product is:

- **A.** The page generates one dispute for one user-chosen error type. Needs
  a loan fetch (`/api/student-loans/[id]`), an error-type selector, an
  evidence input, and the list/`selectedStrategy` state collapses to one
  object. Smallest honest change; loses the "compare strategies" framing the
  UI is built around.
- **B.** The page generates one dispute per plausible error type and presents
  them as alternatives. Matches the existing UI, but multiplies AI cost per
  page load by the number of error types and needs a rule for which types are
  plausible for a given loan — which nothing currently computes.
- **C.** A new route returns ranked candidate strategies *without* generating
  letters, and letters are generated on selection. Cheapest at runtime and
  closest to what the UI promises; the most new code.

Option C is the one I would build: it is the only one where the page's own
`handleGenerateLetter` (which already exists and already generates on demand)
stops being redundant with the page load.

## What the page's own types tell you

`DisputeStrategy` in `page.tsx:7` lists `dispute_id`, `loan_id`,
`error_type`, `dispute_strategy`, `letter_content`, `success_probability`,
`estimated_timeline`, `required_documentation`, `legal_precedents`,
`created_at`. That is the shape `generateStudentLoanDispute` returns per
dispute, which is evidence the page was written against a route that returned
several of them. Either that route was never built or it was removed.

## Until then

`scripts/audit-response-envelope.mjs` carries the mismatch in `BASELINE`
pointing here, so the gate stays green without the defect being forgotten.
The page is not linked from primary navigation; it is reachable only with an
explicit `?loan=` parameter.

## Related

`docs/specs/expert-marketplace-wiring.md` is the same category — a built
service with no reachable caller — and was recorded the same way.
