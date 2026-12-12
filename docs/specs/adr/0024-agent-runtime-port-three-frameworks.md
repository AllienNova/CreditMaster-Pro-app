# ADR-0024 — One AgentRuntime port, three framework adapters, agents propose and services act

- **Status:** Proposed (owner chose "port and all three in production" on 2026-12-11; this ADR fixes the shape)
- **Date:** 2026-12-11
- **Deciders:** owner (framework choice); engineering (port shape, assignment)
- **Confidence:** medium (framework fit is from docs, not from a running spike; R-AG-01 spikes before any migration)
- **Related:** ADR-0025 (credentials), ADR-0026 (trading containment), `docs/specs/program-20261211/research-notes.md`, `docs/specs/program-20261211/current-architecture.md` §7

## Context

1. Four unrelated model-call paths exist today with no shared retry, cost or logging: `ModelRouter.complete` → `ProviderRegistry` (21 modules), direct `AIMLService` (`ai-orchestrator.ts`, `signal-generator.ts`, voice route), a raw `fetch` in `src/lib/trading/agents/base-agent.ts`, and the `openai` SDK in `src/lib/tax/documents/providers/openai-vision-provider.ts` (current-architecture.md §1).
2. Nothing uses native tool calling, structured-output modes or streaming. Only trading agents and compliance review validate output with Zod (`base-agent.ts:150`, `ai-orchestrator.ts:642`).
3. No model output reaches an order, payment or mailing today. The one live order path, `pctt-trading-service.ts:592`, is rule-based; `llmTradingEngine` is exported from `src/lib/trading/index.ts:70` and has no production caller (verified 2026-12-11).
4. The Claude Agent SDK spawns a `claude` CLI subprocess with disk and about 1 GiB per session, which does not fit Vercel serverless functions (research-notes.md §2). `@anthropic-ai/sdk` provides a tool runner for in-process loops.
5. OpenAI Agents SDK tool guardrails do not cover handoffs or hosted MCP tools and "do not undo external tool side effects" (research-notes.md §1). Authorization therefore cannot live inside framework guardrails.

## Decision

We will route every model call through one `AgentRuntime` port in `src/lib/agents/runtime/` with three adapters: OpenAI Agents SDK (`@openai/agents`), Anthropic (`@anthropic-ai/sdk` tool runner and manual loop; **not** `@anthropic-ai/claude-agent-sdk`), and Google ADK (`@google/adk`). Agents may only call tools the port registers for them, and every tool with an effect other than `read` goes through a deterministic service that re-checks authorization, caps and human confirmation.

## Rationale

- One port gives the four paths one retry policy, one cost ledger, one PII guard and one trace sink, which the code lacks today.
- Each framework uses its own vendor's models natively; the OpenAI Agents SDK non-OpenAI adapter is beta (research-notes.md Decision inputs), so cross-vendor use inside one framework is avoided.
- Keeping side effects in services means a prompt-injected model can at worst propose an action that the service refuses, which matches research-notes.md "where to enforce tool authorization".

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| One framework for all agents | Least code | Owner asked for all three; loses Gemini multimodal and Claude long-form strengths | Owner decision 2026-12-11 |
| Claude Agent SDK for Claude agents | Full agent harness | Subprocess, disk, ~1 GiB/session; multi-tenant isolation burden | Does not fit serverless (Context 4) |
| Frameworks called directly from features, no port | Fast to start | Four paths become seven; no shared auth, cost, PII | Repeats the current fragmentation |
| Keep custom BaseAgent, upgrade SDKs only | Lowest risk | Rejected by owner | Owner decision |

## Consequences

### Positive
- Uniform `RunResult` with usage, cost, model, provider, toolCalls and traceId for every call.
- Framework swap per agent is a config change behind the port.

### Negative
- Three SDK upgrade streams to track; three sets of breaking changes.
- `@google/adk` session and serverless behaviour is unverified until the spike (research-notes.md §3).

### Neutral / follow-ups
- Per-agent assignment table lives in `docs/specs/program-20261211/architecture.md` §3 and changes only with an eval result.
- Tracing export to OpenAI is disabled by default (`OPENAI_AGENTS_DISABLE_TRACING=1`) and replaced by our own trace processor, because traces carry financial data.

## Implementation notes

- Port: `run<T>(spec, input, ctx)`, `stream(spec, input, ctx)`; `AgentSpec` = id, instructions, model policy, tools, outputSchema (Zod), handoffs; `RunContext` = userId, traceId, budget, guardrails. Derived from current-architecture.md §7.1.
- Tool definition carries `effect: read | write | money | external`; non-`read` tools require a `confirm` token minted by the UI and verified server-side.
- Pre-call guardrail: `redactPII` applied on the port for every adapter (closes SEC-015).
- Session store: one Supabase table pair, RLS by `user_id`.
- Contract tests per adapter against recorded fixtures; a live smoke per adapter behind `doppler run` in CI nightly.

## Revisit triggers

- The R-AG-01 spike shows `@google/adk` cannot run in a Vercel function within 10 s cold start or needs persistent disk.
- `@openai/agents` reaches 1.0 with breaking changes to tools or tracing.
- Anthropic ships a serverless-safe Agent SDK mode.
- Any eval shows an assigned framework below the agent's acceptance score for two consecutive runs.

## References

- research-notes.md §1-§3, Decision inputs; current-architecture.md §7; security-findings-part2.md SEC-015, SEC-017.
