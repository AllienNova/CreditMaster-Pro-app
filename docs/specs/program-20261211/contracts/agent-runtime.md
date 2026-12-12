# Contract — AgentRuntime port and model-vendor calls (internal)

- **Owner:** ai-runtime (engineering lead: repository owner)
- **Version:** 1.0.0. The port is a TypeScript interface; a breaking change bumps major, keeps the old
  signature as a deprecated overload for one minor release, and updates every caller in the same PR.
- **Status:** Proposed with ADR-0024, ADR-0025. Written before R-AG-04 (critic F-005).
- **Vendors covered:** OpenAI (via `@openai/agents`), Anthropic (via `@anthropic-ai/sdk`), Google (via
  `@google/adk` / `@google/genai`), AIML gateway (fallback, OpenAI-compatible HTTP).

## 1. Interface (TypeScript, normative)

```ts
type Effect = "read" | "write" | "money" | "external";

interface ToolDef<A, R> {
  name: string;                       // unique per agent
  description: string;
  params: ZodType<A>;                 // validated before execute
  effect: Effect;
  execute(args: A, ctx: ToolContext): Promise<R>;   // runs in a domain service, never in the adapter
}

interface AgentSpec<T> {
  id: string;                         // stable, e.g. "letters.dispute.v1"
  instructions: string;
  modelPolicy: { canonical: string; fallbacks: string[] };   // ids from model-ids.ts
  tools: ToolDef<unknown, unknown>[];
  outputSchema?: ZodType<T>;
  handoffs?: string[];                // other AgentSpec ids
  adapter: "openai" | "anthropic" | "google";
}

interface RunContext {
  userId: string;                     // from the authenticated session only
  traceId: string;
  feature: string;                    // cost attribution
  budgetUsd: number;                  // remaining for this user-month
  confirmToken?: string;              // required for non-read tools
}

interface RunResult<T> {
  output: T;                          // validated against outputSchema when present
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
  model: string; provider: string; traceId: string;
  toolCalls: { name: string; effect: Effect; status: "ok" | "refused" | "error" }[];
}

interface AgentRuntime {
  run<T>(spec: AgentSpec<T>, input: AgentInput, ctx: RunContext): Promise<RunResult<T>>;
  stream(spec: AgentSpec<string>, input: AgentInput, ctx: RunContext): AsyncIterable<RunEvent>;
}
```

## 2. Error model

Typed errors, never raw SDK objects: `BudgetExceeded`, `GuardrailRefused` (PII or policy),
`ToolRefused` (authz, missing confirm token, cap), `OutputInvalid` (schema), `VendorUnavailable`
(after retries and fallback), `VendorRejected` (4xx other than 429). API routes map them to
402, 422, 403, 502, 503, 400 respectively.

## 3. Vendor-call policy (every adapter and AIML)

| Item | Rule |
|---|---|
| Auth | Keys from Doppler (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `AIML_API_KEY`); never logged |
| Timeout | 30 s per non-streaming call; 10 s to first token on stream; letters 90 s |
| Retry | Max 2, jittered backoff, on 429/5xx/network; honour `retry-after`; no retry on other 4xx |
| Fallback | Next canonical model in `fallbacks`, then AIML with the AIML id from `model-ids.ts`; only on `VendorUnavailable` or missing key |
| Circuit breaker | Per vendor: open after 5 consecutive failures for 30 s |
| Idempotency | Model calls are not idempotent; tool `execute` for `write`/`money`/`external` requires an idempotency key derived from `confirmToken` |
| Outbound rate limit | Per-vendor token bucket sized to the org tier; 429s counted as a metric |
| Inbound rate limit | Per user, per feature, enforced by the calling route (see ai-chat.yaml) plus `budgetUsd` |
| PII | `redactPII` on all text input before the adapter; SSN-bearing images reach a vendor only as locally redacted text (no image part), or as images to a vendor whose written ZDR/DPA is on file (R-AG-08) (FR-007); outputs stored redacted |
| Retention | ZDR requested (R-OWN-05); no Batch, Files or OpenAI Conversations with user data; OpenAI trace export disabled |
| Observability | One span per model call and tool call: `{trace_id, agent_id, adapter, model, latency_ms, tokens_in, tokens_out, cost_usd, status, error_class}`; prompts and outputs not logged |
| Versioning | SDK versions pinned exactly; upgrade per ADR-0030 one per commit |

## 4. Tests that make this contract executable

- Adapter contract suite: same five fixtures through all three adapters, asserting `RunResult` shape,
  schema validation, typed errors and usage fields.
- Guardrail tests: SSN, account number and DOB redacted before the adapter's send (spy).
- Tool tests: non-read tool without `confirmToken` → `ToolRefused`; tool `userId` ignores model-supplied ids.
- Fallback test: vendor 503 twice → fallback model used and recorded in `RunResult.model`.

## Revision History

- 2026-12-11: created in response to critic F-005.
- 2026-12-11: critic cycle 2 (N-001): SSN-image rule aligned with R-AG-08.
