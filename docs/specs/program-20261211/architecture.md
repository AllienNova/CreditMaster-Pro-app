# Target architecture — Program 2026-12-11

Current state: current-architecture.md. Decisions: ADR-0024..ADR-0030.

## 1. System diagram

```mermaid
flowchart LR
  subgraph Client
    Web[Next.js pages] --- Mobile[Expo app]
  end
  Web & Mobile --> API[API routes withAuth/withPermission]
  API --> Svc[Domain services: trading, credit-repair, financial, plaid]
  API --> RT[AgentRuntime port]
  RT --> G[Guardrails: redactPII, budget, tool allowlist]
  G --> OA[OpenAI Agents SDK adapter]
  G --> AN[Anthropic SDK adapter]
  G --> GA[Google ADK adapter]
  G -. retryable error or no key .-> AIML[AIML gateway]
  OA & AN & GA -- tool call proposal --> TB[Tool broker]
  TB -- read --> Svc
  TB -- write/money/external + confirm token --> Svc
  Svc --> RG[Risk gateway + flags fail-closed]
  RG --> Broker[Alpaca/DriveWealth paper]
  Svc --> Plaid[Plaid sandbox SDK 52]
  Plaid -- signed webhooks --> API
  RT --> Ledger[(agent_runs, agent_tool_calls, cost ledger)]
  Svc --> DB[(Supabase Postgres + RLS)]
```

## 2. Modules

| Module | Path (new or existing) | Responsibility | Traces to |
|---|---|---|---|
| AgentRuntime port | `src/lib/agents/runtime/` (new) | `run`, `stream`, guardrails, fallback, cost, trace | FR-006, FR-007, FR-009 |
| Adapters | `src/lib/agents/adapters/{openai,anthropic,google}.ts` (new) | Map AgentSpec to each SDK | FR-006 |
| Tool broker | `src/lib/agents/tools/` (new) | Registry, effect classes, confirm-token verify, audit | FR-008 |
| Model id table | `src/lib/ai/providers/model-ids.ts` (new) | Canonical → per-provider ids | FR-009 |
| Agent ledger | migration `agent_runs`, `agent_tool_calls` (new) | Records per run and tool call | FR-007, NC-07 |
| Trading halt | `trading_accounts.trading_halted`, flag `trading_live_orders`, per-user broker credential required, platform-key branch deleted | Fail-closed live path, single halt | FR-011, FR-012 |
| Credit containment | flags `credit_bureau_submit`, `credit_bureau_pull`; consent table | Contain CR-07, INT-014 | FR-013 |
| Plaid client | `src/lib/plaid/{client,errors}.ts` (new); `plaid_items.transactions_cursor` | One client, redacted errors, sync cursor | FR-010 |
| Dogfood harness | `scripts/dogfood/` (extends `dogfood-sweep.mjs`) | Manifest, screenshots, axe, keyboard, interaction, request log | FR-001..FR-004 |
| Onboarding completion | `src/app/onboarding/complete/page.tsx` | Call `POST /api/onboarding/complete`; email verification gate | FR-005, FR-021 |
| Observability | Sentry + structured log sink; alert rules; SLO dashboard (R-OBS-01) | Errors, alerts, SLOs | FR-020 |
| Adapter rollout flags | `agent_adapter.<id>` in `src/lib/flags` | Per-agent revert to legacy path; canary | FR-006 |
| Billing containment | checkout/pricing catalog | Hide AI-letter quota items before D4 | FR-013 |

## 3. Agent framework assignment (changes only with an eval result; ADR-0024)

| Agent | Adapter | Model (canonical) | Tools and effect | Reason |
|---|---|---|---|---|
| Trading specialists x7 + consensus arbiter | OpenAI Agents SDK | OpenAI flagship (id confirmed at R-AG-02) | read-only market data; output is a proposal | Agents-as-tools fan-in; Zod outputs match `agent-schemas.ts` |
| Financial chat + action intents | Anthropic | `claude-sonnet-5-5` | read; write (goal, budget) with confirm | Longest tool loop; manual loop gives approval gates |
| Dispute, goodwill, strategy letters + compliance review | Anthropic | `claude-opus-5-5` draft and review | none; output is text the user sends | Long-form; router already ranks Claude first (`model-router.ts:65-69`) |
| Tax document extraction | Google ADK | Gemini (id confirmed at R-AG-02) | none | Multimodal input (F9). Off (`tax_doc_extraction`) until R-AG-08: local OCR + SSN/TIN redaction before any vendor call, or written vendor ZDR/DPA on file |
| Signal consensus / `getConsensus` | Google ADK parallel agent | Gemini + one branch per other vendor through the port | read-only | Parallel-then-merge shape |
| Coach, credit analysis, loan strategy, 10 one-shot engines | Cheapest adapter passing eval | per eval | none | One-shot JSON |
| Rule engines named "AI" (F5) | none | none | n/a | Renamed to say what they are |

## 4. Data

- `agent_runs(id, user_id, agent_id, adapter, model, trace_id, input_hash, output jsonb, tokens_in, tokens_out, cost_usd, status, created_at)`; RLS: user reads own; service_role writes.
- `agent_tool_calls(id, run_id, tool, effect, args_redacted jsonb, confirm_token_id, result_status, created_at)`.
- `agent_sessions`, `agent_session_messages` replace the two chat stores (F11) after a copy migration with rollback.
- Every migration follows ADR-0001 and runs on a copy first (global data-integrity rule).

## 5. Cross-cutting

| Concern | Rule |
|---|---|
| AuthZ | Tools carry `userId` from the session, never from model output; RBAC re-checked in the service. |
| PII | `redactPII` on the port pre-call; SSN-bearing images reach a vendor only as locally redacted text (no image part), or as images to a vendor whose written ZDR/DPA is on file (R-AG-08); no prompts in logs. |
| Secrets | Doppler only; Plaid and model errors pass through redacting wrappers. |
| Flags | Safety flags read fail-closed (error → off), unlike `src/lib/flags/edge.ts` today (SEC-002). |
| Observability | Trace id per run; spans per model/tool; OpenAI tracing export off; sink and alerts per R-OBS-01. |
| Contracts | `contracts/*.yaml` (owner, versioning, inbound rate limit) and `contracts/agent-runtime.md` for the port and vendor calls. |
| Cost | Per-user budget checked before each call (NFR-001). |

## 6. Decision log

| Decision | Constraint | Alternatives | Confidence | ADR |
|---|---|---|---|---|
| Port + 3 adapters, agents propose / services act | Owner choice; guardrails cannot undo side effects | One framework; no port | medium | 0024 |
| Anthropic SDK not Claude Agent SDK | Serverless, multi-tenant | Agent SDK in containers | high | 0024 |
| Doppler direct keys, AIML fallback | Native tools, owner choice | AIML only | high | 0025 |
| Live trading contained | TR-01, SEC-012/013 | Keep; delete | high (containment) | 0026 |
| Credit repair contained | CR-02, CR-07, INT-014 | Disclaimer; drop | high (containment) | 0027 |
| Dogfood evidence standard | Design rule; render-only gap | Re-run old sweep | high | 0028 |
| Plaid 52, sync, one webhook URL | INT-001..005 | Stay on 41 | medium | 0029 |
| Upgrade order | `next` critical | All at once | medium | 0030 |

## Revision History

- 2026-12-11: created.
- 2026-12-11: critic cycle 1: tax extraction gated, observability, rollout flags, billing containment, live-trading credential rule, contracts row.
- 2026-12-11: critic cycle 2 (N-001): one SSN-image rule.
