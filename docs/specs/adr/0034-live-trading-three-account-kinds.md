# ADR-0034 — Live trading on Linked and Fynvita Brokerage Accounts in every Mode, admitted only by the Admission Sequence

- **Status:** Accepted (owner, grilling session 2026-12-12, Q14-Q17); supersedes the paper-only target and "re-platform after counsel" parts of ADR-0026
- **Date:** 2026-12-12
- **Deciders:** owner; counsel and broker partners gate switching it on
- **Confidence:** medium (partner approvals and counsel opinion pending; other-broker trading path unevaluated)
- **Related:** ADR-0026 (containment kept), ADR-0033, `CONTEXT.md` (Paper Account, Linked Brokerage Account, Fynvita Brokerage Account, Live Order, Mode, Admission Sequence)

## Context

1. Live orders today use Fynvita's own Alpaca keys (`src/app/api/trading/orders/route.ts:365-379`); M1 deletes that branch (ADR-0026).
2. The owner wants three account kinds: Paper, Linked (user's own account at Alpaca or any broker) and Fynvita Brokerage Accounts (Alpaca Broker API), with holdings at other brokers visible and tradeable.
3. The owner wants every Mode, AUTONOMOUS included, able to place Live Orders, with the user choosing the Mode and deterministic rules gating each order.
4. Counsel's opinion on broker-dealer and adviser status (D3) and partner approvals are pending.

## Decision

We will build all three live paths now behind `trading_live_orders` (off): Alpaca Connect for Linked accounts, Alpaca Broker API for Fynvita Brokerage Accounts, and other brokers through direct broker APIs or an aggregator chosen by an evaluation ADR. Every Live Order, in any Mode, must pass the full Admission Sequence from the pinned Strativion Package server-side and fail closed; AUTONOMOUS live additionally needs the user's recorded opt-in with Risk Limits inside the package maxima. The flag turns on only after counsel and the relevant partner approve.

## Rationale

- Owner decision: build ahead of approvals to shorten time to launch, accepting rework risk.
- The Admission Sequence, not per-order human confirmation, is the safety mechanism across Modes; it is deterministic and testable.

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| Design now, build after counsel | Avoids rework | Slower to launch | Owner chose (b) |
| AUTONOMOUS paper-only | Lowest adviser risk | Owner wants live autonomy | Owner decision |
| Other brokers view-only | Uses Plaid, no new integrations | Owner wants trading there too | Owner decision |

## Consequences

### Positive
- One `BrokerAccount` port serves Paper, Linked and Fynvita accounts.

### Negative
- About 25-40 engineering days (hypothesis) that counsel's answer may force to change.
- Each broker or aggregator adds its own terms and failure modes.

### Neutral / follow-ups
- Aggregator evaluation ADR before any non-Alpaca trading code.
- Sandbox dogfood for each path; paths without a sandbox are UNMEASURED.

## Implementation notes

- Per-user credential storage encrypted like Plaid tokens; no platform keys for user orders (ADR-0026).
- `orders.admission_package_version` (ADR-0033); kill switch and `trading_halted` apply to every path.

## Revisit triggers

- Counsel's D3 opinion; Alpaca Connect commercial approval; Broker API agreement; aggregator evaluation result.

## References

- ADR-0026; regulatory-review.md TR-01..TR-07; integration-review.md INT-007..INT-012.
