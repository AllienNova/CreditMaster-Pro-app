# AI strategies page: unreachable results, canned engine

Found by `npm run audit:response-envelope` on 2026-10-23, after its caller
side moved from a regular expression to the TypeScript AST and began reading
casts. Recorded rather than fixed: making the page work would put invented
advice in front of users, and whether the page should exist is a product
decision.

## What is broken

`/ai-strategies?loan=<id>` is linked from primary navigation ("AI strategies",
`src/lib/navigation/primary-nav.ts:173`) and from each loan on
`/student-loans` (`src/app/student-loans/page.tsx:95`). Every visit with a
loan shows "Failed to fetch strategies".

**1. The requests cannot succeed.** The page posts `{ loan_id }` to
`/api/ai/recommend-strategy`, which returns 400 unless the body has a `loans`
array (`route.ts:22`). "Generate Execution Plan" posts `{ strategy_id,
loan_id }` to `/api/ai/orchestrate`, which needs `strategies` and `loans`.
Neither route reads an id or loads a loan.

**2. The response keys were wrong.** The page read `.strategies` and
`.execution_plan`; the routes answer `{ success, recommendation, timestamp }`
and `{ success, orchestration, timestamp }`. Casts (`as T`) hid this from
tsc. This part is fixed: the page now reads `recommendation` and
`orchestration`, pinned by `src/app/ai-strategies/__tests__/page.test.tsx`.

## Why the request is not fixed too

Behind both routes is `src/lib/student-loan-ai-engine.ts`, which
`scripts/mocks-baseline.json` already lists as fabrication debt. Its
recommendations are assembled from constants: `success_probabilities:
{ overall: 0.7 }`, `risk_assessments: { level: "medium" }`, the same two
`optimal_strategies` for every loan. The page renders an "AI Confidence Score"
("Our AI models are N% confident in this strategy based on analysis of
similar cases and federal regulations") and its header claims
"recommendations powered by 300+ AI models". Wiring the request would turn a
page that fails into one that presents canned values as personal analysis of
a federal student loan.

## Options

- **A. Withdraw.** Remove the navigation entry and the student-loans link,
  and have `/ai-strategies` say the feature is not available. Smallest
  change; nothing invented reaches a user.
- **B. Build the engine first.** Replace the constants with analysis that
  can be explained (loan type, status, servicer, the borrower's own data),
  drop the confidence claim unless something measures it, then send the
  user's loans from the server (`loans` loaded by id and owner, not trusted
  from the client) and keep the page.
- **C. Wire it as it is.** Not recommended: it publishes the canned output
  described above.

A is what I would do now, with B as the path back.

## Until then

The response keys are correct and tested, so the gate is green without a
baseline entry. The request defect and the engine remain, listed with the
owner items for the review-1792706547 run.

The section's disclosure is now the general-information notice; it was the
trading one ("Paper trading uses simulated money"), wrong under every option
above. The header's "300+ AI models" and the confidence score are part of the
decision itself: A removes them with the page, B must replace or drop them.
