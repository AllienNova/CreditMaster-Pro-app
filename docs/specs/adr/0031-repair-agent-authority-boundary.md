# ADR-0031 — A Repair Agent audits and drafts on its own; the user opens Cases, spends credits and always sends

- **Status:** Accepted (owner, grilling session 2026-12-12, Q6)
- **Date:** 2026-12-12
- **Deciders:** owner
- **Confidence:** high
- **Related:** ADR-0024 (agents propose, services act), ADR-0027 (CROA posture), `CONTEXT.md` (Repair Agent, Case, Dispute, Remedy), regulatory-review.md CR-07, AG-02

## Context

1. The Terms say Fynvita does not "Communicate with credit bureaus on your behalf" (`src/app/terms/page.tsx:214`); AG-02's compliance rests on "the consumer reviews and sends".
2. CROA's definition of a credit repair organization includes one that *performs* a service to improve credit (15 USC 1679a(3)); an agent that sends letters for the user moves Fynvita closer to that.
3. Repair Protocols (CONTEXT.md) run many steps over months; without a boundary, an agent could open Cases, generate paid letters and advance steps with no user act.

## Decision

A Repair Agent may run Report Audits, classify Findings (the user may reclassify), draft the next Dispute, start statutory clocks and propose the next Remedy. Opening a Case and generating a letter that costs credits each need the user's confirm token. Only the user sends any letter, complaint or request; Fynvita records that the user sent it.

## Rationale

- Keeps the product a self-help tool on the "perform" prong while counsel decides D4.
- Credit spend needs consent; a confirm token makes that a server-checked fact, not a UI promise.

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| Agent opens Cases and generates letters; user only approves sending | Faster | Spends credits without consent; closer to "performing" | Owner chose the stricter boundary |
| Agent sends through a mail provider | Least effort for user | Contradicts Terms; CRO exposure; no mail provider exists | Contradicts CR-07 |

## Consequences

### Positive
- Every credit charge and every outbound communication has a recorded user act.

### Negative
- More taps per Case; protocols must be designed for user-paced steps.

### Neutral / follow-ups
- Tool effect classes (ADR-0024): Report Audit and drafting are `read`/`write` without money; letter generation is `money`; sending is not a tool at all.

## Implementation notes

- Tool broker refuses `money` tools without a confirm token minted by the UI for that Case and step.
- `disputes` rows gain `sent_by_user_at` set only from the user's own action.

## Revisit triggers

- Counsel's D4 opinion permits Fynvita to send on the user's behalf (posture B with a CROA contract).
- A mail provider is added.

## References

- CONTEXT.md; regulatory-review.md CR-01, CR-07, AG-02; 15 USC 1679a(3).
