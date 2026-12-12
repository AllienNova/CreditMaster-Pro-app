# ADR-0026 — Live trading is off and fails closed until users trade in their own broker accounts

- **Status:** Proposed (needs owner decision D3 and counsel review; containment part can ship before counsel)
- **Date:** 2026-12-11
- **Deciders:** owner; outside counsel (broker-dealer and adviser status); engineering (containment)
- **Confidence:** high for containment; low for the legal conclusion until counsel reviews
- **Related:** ADR-0024, `docs/specs/program-20261211/regulatory-review.md` TR-01..TR-07, security-findings-part2.md SEC-012..SEC-014, SEC-018, SEC-022

## Context

1. `src/app/api/trading/orders/route.ts:365-379` sends every user's live order through the platform's own `ALPACA_API_KEY` with `paperTrading: false` (verified 2026-12-11). The regulatory review reads this as unregistered broker-dealer activity (TR-01, P0) and GUIDED/AUTONOMOUS as personalized advice (adviser registration question).
2. The kill switch writes `trading_accounts.autonomous_enabled=false` (`autonomous-executor.ts:380`) while the executor checks only `operating_mode` (`:53`) and the scheduler poller selects by `operating_mode` and `is_active` (`standalone-server.ts:86-88`). A failed kill-switch write is caught and logged only (`:382-384`). Verified 2026-12-11.
3. A failed mode lookup falls back to GUIDED with live orders allowed; a pre-market checklist error lets the order proceed (SEC-013). GUIDED "confirmation" is a flag returned after the order is placed (SEC-018).
4. The PDT gate (`compliance/gates/pdt-gate.ts`) enforces a FINRA rule replaced effective 2026-06-04 (SEC release 34-105226; regulatory-review.md TR-07).
5. Paper trading default `paperTrading: true` (`pctt-trading-service.ts:169`) is today's only barrier for AUTONOMOUS.

## Decision

We will delete the platform-key live branch (`orders/route.ts:364-379`) so that a live order requires BOTH a per-user broker credential AND the server flag `trading_live_orders` (default off, no client override, fail closed on any read error), make the kill switch and every mode check read one `trading_halted` column, stop charging credits per trade (`src/lib/credits/credit-costs.ts:5` `trade_execution`, TR-02), and re-platform live trading on per-user broker accounts (Alpaca Broker API or Connect OAuth) only after counsel signs off. Flipping the flag alone can never re-enable omnibus trading, because no code path holds platform keys for user orders.

## Rationale

- Containment removes the P0 exposure without deleting paper trading, which is the dogfood target.
- One halt column ends the split-brain between `autonomous_enabled` and `operating_mode`.
- Per-user accounts at a registered broker move custody and KYC to the broker, which is the usual structure the review cites (Alpaca Broker API docs).

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| Keep platform-key live trading | No work | P0 regulatory exposure; one key compromise trades for all users | Unacceptable |
| Delete live trading code | Smallest surface | Loses work needed later | Flag is reversible |
| Register Fynvita as BD/RIA | Full control | Months, capital, compliance staff | Owner and counsel decision, not engineering |

## Consequences

### Positive
- No live order can leave the system in dogfood or beta.
- Halt is one write, checked in three places, with a test for each.

### Negative
- Trading demos are paper-only until the re-platform.

### Neutral / follow-ups
- PDT gate replaced by reading the broker's buying power and restrictions at order time.
- GUIDED confirmation moves before `placeOrder`, with a server-minted confirm token.

## Implementation notes

- `src/lib/flags`: `trading_live_orders` read with fail-closed semantics (error → off).
- Migration: `trading_accounts.trading_halted boolean not null default false`; kill switch sets it and `operating_mode='watch'` in one RPC; executor, poller and `pctt-trading-service.executeTrade` all check it.
- Tests: kill switch stops a running scheduler within one poll; mode lookup failure blocks; checklist error blocks; GUIDED without token never reaches `placeOrder`; block-proof: with the flag ON and no per-user credential, a live order is refused and `ALPACA_API_KEY` is never read (spy on `process.env` access in the route).
- Rollback: `trading_halted` migration has a down migration (drop column) tested on a copy; flag defaults off so rollback of code leaves live disabled.
- Alerting: kill-switch fire and any halt-write failure emit an alert event (R-OBS-01).

## Revisit triggers

- Counsel opinion received (either direction).
- Alpaca Broker API account approved for Fynvita.
- Any change to FINRA 4210 phase-in (ends 2027-10-20).

## References

- regulatory-review.md TR-01..TR-07; security-findings-part2.md; `src/app/api/trading/orders/route.ts:365-379`.
