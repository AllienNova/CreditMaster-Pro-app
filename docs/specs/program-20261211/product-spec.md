# Product spec — Program 2026-12-11: dogfood everything, agent runtime, Plaid, trading and credit-repair refresh

Mode: hybrid. Inputs: BRIEF.md (owner decisions 2026-12-11), research-notes.md, current-architecture.md,
route-inventory.md, security-findings.md, security-findings-part2.md, regulatory-review.md,
integration-review.md, smoke-test-report.md.

## 1. Problem

1. No screen or workflow has been exercised with forms, a11y and keyboard against a real backend; the last
   sweep (2026-09-15) was render-only (route-inventory.md §2).
2. The AI layer has four disconnected call paths, no tool calling, no shared PII guard or cost ledger
   (current-architecture.md F6, F7; SEC-015).
3. Trading and credit repair carry live legal and safety exposure: platform-key live orders (TR-01), a
   kill switch that does not halt (SEC-012), bureau submission contradicting the Terms (CR-07), advance
   fees for disputes (CR-02).
4. Plaid is half-wired: webhooks never arrive (INT-001), mobile Link cannot finish (INT-002).

## 2. Users

| User | Need from this program |
|---|---|
| Owner (operator) | Evidence that every screen works; a launch decision based on it |
| Closed-beta consumer | Onboard, link a bank in sandbox, budget, dispute, paper-trade without dead ends |
| Admin | Reach all 12 admin screens with a server-assigned role |
| Counsel | A precise list of regulatory questions with code evidence |

## 3. Functional requirements (EARS; MoSCoW)

| ID | Pri | Requirement |
|---|---|---|
| FR-001 | MUST | WHEN the dogfood run completes, the system SHALL have, for each of the 203 web pages and each role allowed to see it (free, standard, pro, family, admin, super_admin, fresh), four screenshots (390/768/1280/1440), axe serious+critical = 0, a keyboard pass, one asserted primary interaction and a recorded visual-review verdict against `docs/design/CONSTITUTION.md`, or a filed finding (ADR-0028). |
| FR-002 | MUST | WHEN the mobile run completes, each of the 233 mobile screens SHALL have, on the iOS simulator signed in against the local backend, a screenshot, zero red-box errors, one declared and asserted interaction and an accessibility-label check, with the same depth on the Android emulator (D8: full parity), or a filed finding; journeys 1-7 run on both platforms. |
| FR-003 | MUST | The dogfood run SHALL exercise at least 90% of the 578 API handlers (request log as evidence) and SHALL give each other handler a reason from {flag-off, webhook-only, cron, admin-only-destructive, dead} (D7). |
| FR-004 | MUST | The eight journeys in route-inventory.md §4.5 SHALL each run end to end with database assertions (passkey routes expected 404 per ADR-0023); journey 8 SHALL probe all 283 mutating handlers cross-user. |
| FR-005 | MUST | WHEN a user finishes onboarding on web or mobile, the system SHALL set `onboarding_completed` server-side through `POST /api/onboarding/complete`. (Web page `src/app/onboarding/complete/page.tsx` makes no API call today, verified 2026-12-11.) |
| FR-006 | MUST | Every model call SHALL go through the AgentRuntime port with adapters for OpenAI Agents SDK, Anthropic SDK and Google ADK, each serving at least one production agent (ADR-0024). |
| FR-007 | MUST | WHEN the port sends input to a model, it SHALL apply PII redaction, record tokens and cost against `user_id` and feature, and emit a trace to the internal sink (R-OBS-01). IF an input is an image that may carry an SSN, THEN the system SHALL NOT send it to any vendor unless it was redacted locally first or the vendor's written ZDR/DPA is on file (R-AG-08). |
| FR-008 | MUST | IF a tool's effect is not `read`, THEN the system SHALL execute it only in a deterministic service after server-side authorization and a UI-minted confirm token. |
| FR-009 | MUST | The runtime SHALL read vendor keys from Doppler and fall back to AIML only on retryable errors or a missing key, using per-provider model ids (ADR-0025). |
| FR-010 | MUST | In sandbox, web and mobile SHALL complete Link → exchange → accounts → transactions/sync, receive verified webhooks at one URL, and revoke the item at Plaid on erasure (ADR-0029). |
| FR-011 | MUST | The system SHALL refuse every live order that lacks a per-user broker credential, and WHILE `trading_live_orders` is off or unreadable SHALL refuse every live order; no code path SHALL use platform broker keys for a user order; WHEN the kill switch fires, schedulers and executors SHALL stop within one poll and an alert SHALL fire (ADR-0026). |
| FR-012 | MUST | Pre-trade compliance gates SHALL use server-side data, fail closed, run on the autonomous path, and replace the PDT gate with broker-reported restrictions (TR-06, TR-07). |
| FR-013 | MUST | WHILE ADR-0027 posture is undecided, bureau submission and pulls without a recorded consent SHALL be off, no unsourced success-rate or point-gain figure SHALL render, AI letters may be sold in beta (D9 (b), risk accepted in delivery-plan.md §8), and mobile SHALL show the CROA disclosure web shows. |
| FR-014 | MUST | Every P0 and P1 finding in gap-analysis.md SHALL be closed with evidence or accepted in writing by the owner with a reason. |
| FR-015 | MUST | `openai`, `@anthropic-ai/sdk`, `@google/genai`, `plaid` and every package with a critical/high production advisory SHALL be on a current major with gates green (ADR-0030). |
| FR-016 | MUST | Image generation SHALL use Nano Banana via Gemini only (`.claude/rules/03-image-generation.md`); references to Flux, Stable Diffusion, Imagen, DALL-E and Midjourney SHALL be zero across `src/`, `scripts/` and `mobile-app/`, tests included. |
| FR-017 | SHOULD | Alpaca and DriveWealth clients SHALL use current API versions, set `client_order_id` idempotency and link OCO legs (INT-008..INT-012). |
| FR-018 | SHOULD | Each production agent SHALL have an eval set and a pass score recorded before it switches frameworks. |
| FR-020 | MUST | The system SHALL alert on kill-switch fire, halt-write failure, webhook signature failure and vendor circuit-open, and SHALL report the SLOs in delivery-plan.md §6 (R-OBS-01). |
| FR-021 | MUST | WHEN a user signs up, the system SHALL require email verification before financial data screens (G-042). |
| FR-022 | MUST | WHEN a user uploads a report from any CRA, the system SHALL run a Report Audit that extracts and redacts locally and produces Findings, each with one Case Type and evidence (ADR-0032). |
| FR-023 | MUST | The system SHALL run each Case through its Repair Protocol from the counsel-approved Protocol Library, and SHALL NOT open a Case, spend credits or send anything without the user's act (ADR-0031). |
| FR-024 | MUST | IF a user asks a Repair Agent for a Prohibited Tactic, THEN the agent SHALL refuse and say why. |
| FR-025 | MUST | The system SHALL record each Remedy's outcome per Case Type, step and recipient, and SHALL show users no success rate until counsel approves a substantiation method. |
| FR-026 | MUST | Every Live Order, in any Mode and any account kind, SHALL pass the full Admission Sequence from the pinned Strativion Package and SHALL record that package version (ADR-0033, ADR-0034). |
| FR-027 | MUST | Users SHALL be able to link brokerage accounts at Alpaca and other brokers, open a Fynvita Brokerage Account, see holdings at any broker, and trade live in them once `trading_live_orders` is on (ADR-0034). |
| FR-028 | SHOULD | Users SHALL see and revoke each bank connection with its purpose and last refresh (NC-08). |
| FR-019 | COULD | New capabilities NC-01..NC-08 (regulatory-review.md §2), each a hypothesis; the owner picks which enter M5. |

## 4. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-001 | Model cost per user per month capped by tier; port refuses calls over budget (number set at R-AG-05, owner decision D6). |
| NFR-002 | Agent p95 latency for chat first token ≤ 3 s in staging (hypothesis; measured at R-AG-07b). |
| NFR-003 | No financial data leaves for vendor tracing; ZDR requested where offered (research-notes.md §6). |
| NFR-004 | Changed-code coverage ≥ 85%; auth, PII, webhook paths 100% branch (`.claude/rules/04-coverage.md`). |
| NFR-005 | WCAG 2.2 AA on every dogfooded route (axe + keyboard). |

## 5. Success metrics

- 203/203 web pages PASS or have a filed finding; 233/233 mobile screens likewise.
- API handlers exercised ≥ 80% (hypothesis target; owner may raise).
- 0 open P0; P1 open only with written owner acceptance.
- 3/3 adapters serving production traffic (each family at 100% for 7 days within R-AG-10 thresholds); 100% of model calls traced through the port.

## 6. Out of scope

- Live trading re-platform onto Alpaca Broker API/Connect (blocked on counsel; ADR-0026).
- Plaid production access.
- Choosing the CROA business posture (owner and counsel; ADR-0027).

## Revision History

- 2026-12-11: created (team-planning hybrid run).
- 2026-12-11: critic cycle 1: FR-001 roles + visual review, FR-002 interactions + Android, FR-004 journey 8, FR-007 SSN images, FR-011 per-user credential, FR-013 billing + mobile CROA, FR-016 scope, FR-020 observability, FR-021 email verification, production metric.
- 2026-12-12: grilling session: FR-002 Android parity, FR-003 90%, FR-013 D9, FR-022..FR-028.
