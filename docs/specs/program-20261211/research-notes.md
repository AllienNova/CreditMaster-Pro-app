# Research notes: agent runtime frameworks, SDK upgrades, models, financial-data concerns

Date: 2026-12-11. Method: WebFetch of vendor docs and GitHub raw files. WebFetch answers come through a summarizing model, so quotes are as relayed; anything the summarizer could not show is marked **unverified**. No source edits, no secrets.

Label key: [F] documented fact, [O] community opinion, [I] my inference.

## 1. @openai/agents (npm latest 0.23.2 per brief)

- [F] Core concepts: Agent (instructions, tools, guardrails, handoffs), tools, handoffs, guardrails, sessions, MCP, streaming, tracing, human-in-the-loop, sandbox agents, realtime agents. Source: https://openai.github.io/openai-agents-js/ and https://raw.githubusercontent.com/openai/openai-agents-js/main/README.md
- [F] Runtimes: Node.js 22+, Deno, Bun fully supported; Cloudflare Workers "experimental" with `nodejs_compat`. Install: `npm install @openai/agents zod`. Vercel serverless (Node runtime) is therefore supported in practice (Node 22+); Vercel Edge runtime is not listed (unverified). Source: README above.
- [F] Guardrails: three families. Input guardrails run only for the first agent in a chain; output guardrails only for the agent that produces final output; tool guardrails wrap every custom function-tool call (input before, output after). Tripwire throws `InputGuardrailTripwireTriggered` / `OutputGuardrailTripwireTriggered`; tool guardrails return `allow | rejectContent | throwException`. Tool guardrails do NOT cover hosted MCP tools, computerTool, shellTool, applyPatchTool, or handoffs. An output guardrail "does not undo external tool side effects". Source: https://raw.githubusercontent.com/openai/openai-agents-js/main/docs/src/content/docs/guides/guardrails.mdx
- [F] Sessions: built-ins are `OpenAIConversationsSession` (server-side Conversations API), `MemorySession` (process memory, dev only, lost on exit), `OpenAIResponsesCompactionSession` (decorator). Custom backend = implement `Session` (5 async methods; Redis, DynamoDB, SQLite suggested); optional `SessionHistoryTransactionAwareSession`; `RunContextAwareSession` for multi-tenant routing. Source: https://raw.githubusercontent.com/openai/openai-agents-js/main/docs/src/content/docs/guides/sessions.mdx
- [I] On Vercel serverless, MemorySession is useless across invocations; use a custom Session over Supabase Postgres (tenant-scoped via RunContextAwareSession) to keep state and keep transcripts off OpenAI. `OpenAIConversationsSession` is not ZDR eligible (see section 6).
- [F] Tracing: on by default on Node/Deno/Bun, off in browsers and when `NODE_ENV=test`. Disable: env `OPENAI_AGENTS_DISABLE_TRACING=1` or `RunConfig.tracingDisabled = true`. Hide payloads: `RunConfig.traceIncludeSensitiveData` (generation and function spans hold LLM and tool inputs/outputs). Redirect: `setTraceProcessors([...])` replaces defaults (nothing goes to OpenAI unless you re-add it); `addTraceProcessor()` adds alongside OpenAI export; `OpenAITracingExporter` accepts `apiKey, endpoint, organization, project`; `setDefaultOpenAITracingExporter()` restores defaults. Serverless: some runtimes lack the export loop, call `getGlobalTraceProvider().forceFlush()` in the request lifecycle (with `waitUntil`). Under an OpenAI ZDR policy "tracing is unavailable". Source: https://raw.githubusercontent.com/openai/openai-agents-js/main/docs/src/content/docs/guides/tracing.mdx. Exported function names (`setTracingDisabled`, `setTracingExportApiKey`, `setSensitiveDataLoggingEnabled`, `BatchTraceProcessor`, `TracingProcessor`) confirmed in the API index: https://openai.github.io/openai-agents-js/guides/tracing/
- [F] Non-OpenAI models: package `@openai/agents-extensions` (`/ai-sdk` subpath) wraps Vercel AI SDK models (spec versions v2, v3, v4). Marked beta. Docs say prefer the native path for OpenAI models. Caveats: some providers reject `strict` tool schemas; deferred tool loading and Programmatic Tool Calling need an OpenAI Responses model; Responses handoffs may raise `Unknown item type: reasoning` unless filtered. Source: https://raw.githubusercontent.com/openai/openai-agents-js/main/docs/src/content/docs/extensions/ai-sdk.mdx
- [F] The SDK can also point at Chat Completions or Responses (`OpenAIChatCompletionsModel`, `OpenAIResponsesModel`, `setOpenAIAPI`, `setDefaultOpenAIClient`, `setDefaultModelProvider` exist in the API index). Source: https://openai.github.io/openai-agents-js/guides/models/ (index only; prose unverified).
- MCP and streaming: guide pages exist (/guides/mcp, /guides/streaming). Details **unverified** (not read).
- [I] Fit: good for a router/triage agent with handoffs and for OpenAI-hosted models. Using it to drive Claude or Gemini is possible only through the beta AI SDK adapter; for those, use the native vendor surface behind the port instead.

## 2. Claude surfaces

### @anthropic-ai/sdk 1.20.0
- [F] Tool runner is in beta: `client.beta.messages.toolRunner({...})`; TypeScript helpers `betaZodTool()` (Zod 3.25.0+) from `@anthropic-ai/sdk/helpers/beta/zod`, and `betaTool()` for JSON Schema. Loops until no tool use or `max_iterations`. Supported on Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5 and earlier. For human-in-the-loop approval or custom logging the docs say use the manual loop. Source: https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-runner
- [F] Structured outputs and strict tool use (`strict: true`) are ZDR eligible (qualified: JSON schema cached up to 24 h). Prompt caching is ZDR and HIPAA eligible; cache reads cost 10% of base input (5% on Opus 5.5 and Sonnet 5.5). Streaming (fine-grained tool streaming) is ZDR eligible. Sources: https://platform.claude.com/docs/en/manage-claude/api-and-data-retention and https://platform.claude.com/docs/en/about-claude/models/overview
- [F] Plain HTTPS client, stateless, no filesystem needs: fits Vercel serverless. [I] Streaming and tool-runner behavior details beyond the above are unverified.

### @anthropic-ai/claude-agent-sdk 0.3.346
- [F] "The Agent SDK spawns and supervises a `claude` CLI subprocess that owns a shell, a working directory, and session files on disk." One session = one subprocess; transcripts default to `~/.claude/projects/`; state is lost on restart or scale-down unless a `SessionStore` adapter is configured. Resource starting point 1 GiB RAM, 5 GiB disk, 1 CPU per agent. Bundles a native binary. Source: https://code.claude.com/docs/en/agent-sdk/hosting
- [F] Hosting patterns documented: ephemeral container per task, long-running, hybrid with SessionStore, multi-agent container. Multi-tenant isolation requires `settingSources: []`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`, per-tenant `CLAUDE_CONFIG_DIR`, per-tenant `cwd`, per-tenant SessionStore prefix, per-tenant egress rules. Same page.
- [F] Anthropic points to Managed Agents as the alternative when you do not want to host the loop; Managed Agents is NOT ZDR or HIPAA eligible (stateful transcripts). Sources: hosting page and retention page.
- [F] Changelog: 0.3.282 added `@anthropic-ai/claude-agent-sdk/core` (smaller entry point), `prewarm()`; 0.3.327 `query()` rejects invalid options; 0.3.333 `mcpServersDelivery` default `'initialize'`; breaking changes appear in 0.3.x minors, so pin exactly. Source: https://raw.githubusercontent.com/anthropics/claude-agent-sdk-typescript/main/CHANGELOG.md (first 100k chars only read).
- [I] Verdict: NOT fit for Vercel serverless request handlers (needs a long-lived subprocess, disk, up to 1 GiB per session). Only fit as a separate container service (Fly.io, which the repo already uses for trading) for agents that truly need a shell and files (code or document work). Financial-advice agents do not.

### Recommendation by role
| Agent role | Claude surface | Reason |
|---|---|---|
| Chat coach, dispute drafting, credit analysis, structured extraction | `@anthropic-ai/sdk` Messages API with tool runner (or manual loop where approval is needed) | Stateless, serverless friendly, ZDR eligible, structured outputs |
| Tool-calling with human approval (payments, orders) | `@anthropic-ai/sdk` manual loop | Docs recommend manual loop for approval gates |
| Long file or code-heavy autonomous work (not in current scope) | claude-agent-sdk in a separate container | Needs subprocess and disk |
(Role names are mine; [I].)

## 3. @google/adk (2.6.0) TypeScript

- [F] README: Node.js 20.19+ (the get-started page says Node 24.13.0+ and npm 11.8.0+; the two disagree, treat as unverified which applies). `LlmAgent`, `FunctionTool` with Zod parameters; built-in Google Search, Maps, Vertex AI Search, URL context, code execution; MCP tools; sequential, parallel, loop, routed workflows; A2A remote agents; ESM, CJS and web bundles. Sources: https://github.com/google/adk-js and https://adk.dev/get-started/typescript/
- [F] Auth: Google AI Studio key `GOOGLE_GENAI_API_KEY`, or Vertex AI via `GOOGLE_GENAI_USE_VERTEXAI` plus project and location. Example model `gemini-flash-latest`. Source: README.
- [F] Dev tooling: `@google/adk-devtools` (`adk run`, `adk web`, `adk create`, `adk deploy cloud_run`). `adk web` "is not meant for use in production deployments". Same sources.
- Sessions, state, Runner, session services (in-memory vs persistent in TS), deployment constraints for Vercel: **unverified** (the pages fetched did not contain them; adk.dev has Sessions, State, Deploy pages not read).
- [I] Probably importable in a Vercel Node function, since it ships as plain JS, but nothing fetched confirms serverless support. Prove with a spike before assigning production agents. A thin ADK-agent-behind-the-port spike should test: `Runner` with a custom Postgres session service, and cold-start cost.

## 4. Upgrade breaking changes

### openai 6.0.0 -> 7.73.0
- [F] 7.0.0 notes list a single breaking change: "require Node.js 22 and codify version support (#2026)". Source: https://github.com/openai/openai-node/releases/tag/v7.0.0
- [F] Later 7.x entries flagged for TypeScript callers: 7.70.0 external storage `provider.type !== 'custom_endpoint'` check before `provider.region`; 7.48.0 Live Responses tool and choice unions (exhaustive switches); 7.44.0 `DecisionItemCreatedEvent.item` unions; 7.43.0 Decisions `instructions` string or array; `gpt-image-1` shut down 2026-10-23. Source: https://raw.githubusercontent.com/openai/openai-node/master/CHANGELOG.md
- [I] These touch beta Live/Decisions/storage types, not chat completions, tool calls, streaming or client construction. 6.x intermediate changes between 6.0.0 and 7.0.0 were not read: **unverified** (the changelog text beyond 7.11 and the 6.x range was not retrieved). Impact on this repo likely small: Node 22 only (repo is Node 24.21.0 per CLAUDE.md).

### @anthropic-ai/sdk 0.71 -> 1.20.0
- [F] 1.0.0 (2026-10-21) carries one flagged breaking change: "api: add support for new API version 2026-10-21". Source: https://github.com/anthropics/anthropic-sdk-typescript/releases/tag/sdk-v1.0.0
- [F] Other impactful items: 0.122.0 beta files/skills moved to GA shapes (type renames, pagination type `BetaFileMetadataPageCursor`); 1.3.0 stopped sending hard-coded query params; 1.4.0 schema validation tightened (`allOf` same `$ref` different descriptions rejected); 1.9.0 streamed tool input rejects non-JSON characters and dated beta headers are deprecated for later removal; 1.18.0 beta user profile fields removed; 0.122.0 TypeScript 5.0 minimum. Source: https://raw.githubusercontent.com/anthropics/anthropic-sdk-typescript/main/CHANGELOG.md (first 100k of 287k chars read).
- [F] Model-side: on Claude 5 models extended thinking `thinking.type: "enabled"` + `budget_tokens` is not accepted; use adaptive thinking and `effort`. Sonnet 5.5 rejects `thinking: {type: "disabled"}`. Source: https://platform.claude.com/docs/en/about-claude/models/overview
- Exact request-shape differences of API version 2026-10-21 vs the 0.71 default: **unverified**. Run `tsc` and the existing AI tests after bump.

### @google/genai 1.50 -> 3.9.0
- [F] 2.0.0 (2026-05-07): breaking only in Interactions API (steps, response_format, SSE event renames); `generateContent` unaffected. Source: https://raw.githubusercontent.com/googleapis/js-genai/main/CHANGELOG.md
- [F] 3.0.0 (2026-11-06): Gemini Developer API clients default to `v1` instead of `v1beta` (Vertex unaffected). Some models (`gemini-flash-latest`, `-preview`) exist only on `v1beta`; Live API and `caches` not on `v1`. Restore via `GOOGLE_GENAI_API_VERSION=beta` or `apiVersion` in client options. Node minimum 22 (pin `^2` for Node 20). `CodeExecutionResultStep.result` is now `Array<Content> | string`. 3.1 to 3.9: no breaking entries. Same source.
- [I] Highest-risk item for this repo: the silent default API version change; set `apiVersion` explicitly.

### plaid (node) 41 -> 52.2.0
- [F] OpenAPI spec versions: 52.2.0 = 2020-09-14_1.822.3; 51.0.0 = 1.799.0. Source: https://raw.githubusercontent.com/plaid/plaid-node/master/CHANGELOG.md (first 100k of 278k chars read).
- [F] Breaking, by version: 42.0.0 investments response types switched to `InvestmentAccount` (from `AccountBase`); removed `recurrence` on `/transactions/enrich`. 43.0.0 removed `protect_results` from `/link/token/get`, removed `/item/handle_fraud_report`. 44.0.0 CRA option interface renames. 47.0.0 Protect and processor enum renames. 48.0.0 removed `/link_delivery/create` and `/link_delivery/get` (use `/link/token/create` with `hosted_link`), `street` nullable on `AddressData`. 49.0.0 asset report investments: `cost_basis` removed from holdings, vesting fields moved; webhook enum capitalisation fixes for Auth/Identity `DEFAULT_UPDATE`; removed `/sandbox/transfer/repayment/simulate`, `/beta/transactions/v1/enhance`; sandbox user config types corrected (liabilities, W2 income). 50.0.0 removed `v1.0` from `PlaidLendScoreVersion`. 51.0.0 "new SDK architecture; legacy SDK moved to `plaid/legacy` entry point" (client construction and imports may change; exact new construction API **unverified**, read the 51.0.0 entry before coding). 52.x: none flagged, but several "breaking for Go" nullability corrections in liabilities, investments, transactions.
- [F] Related non-breaking: `/transactions/sync` accepts OAuth2 token with `transactions:read` scope; `/liabilities/get` adds `loan` and `line_of_credit` objects; `ITEM CONSENT_UPDATED` webhook added; income insights version param.
- Per area: Link token (43.0.0 removal; 48.0.0 hosted link), transactions/sync (no breaking found in the portion read), liabilities (49.0.0 sandbox types; additive objects), income (49.0.0 W2 sandbox types), investments (42.0.0, 49.0.0), webhook verification: unchanged documented flow, see below. Versions 45, 46 and the second 178k chars of the changelog not read: **unverified**.
- [F] Webhook verification (current): JWT in `Plaid-Verification` header, require `alg` = `ES256`, take `kid`, call `/webhook_verification_key/get`, verify signature, reject if `iat` older than 5 minutes, compare SHA-256 of raw body (constant time) with `request_body_sha256` claim; body whitespace sensitive (tab spacing 2). Source: https://plaid.com/docs/api/webhooks/webhook-verification/

## 5. Model IDs

- [F] Anthropic (API IDs, pinned snapshots, 1M context, 128K max output, retirement "not sooner than" Sep 2027 to Nov 2027): `claude-fable-5-2` ($8/$40 per MTok), `claude-opus-5-5` ($4/$20), `claude-sonnet-5-5` ($2/$10), `claude-haiku-5-5` (from $0.10/$0.50). Matches the brief. Suggested defaults [I]: Sonnet 5.5 for general agent work, Haiku 5.5 for routing and extraction, Opus 5.5 for hard reasoning; Fable 5.2 only where needed because Fable and Mythos are Covered Models requiring 30-day retention, incompatible with Legacy ZDR. Source: https://platform.claude.com/docs/en/about-claude/models/overview and retention page.
- [F, medium confidence] OpenAI (as relayed by the fetch summarizer): `gpt-6.3-astra` (flagship, $8/$40), `gpt-6.2-sol` ($2/$10), `gpt-6.1-terra` ($1/$5), `gpt-6-luna` ($0.1/$0.5), 1.05M context, 128K output. No mini or nano names. Source: https://developers.openai.com/api/docs/models. Verify with `client.models.list()` before hard-coding.
- [F, low-medium confidence] Gemini (summarizer flagged the page as looking hypothetical, so confirm): stable `gemini-4-carbon`, `gemini-4-neon`, `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`; preview `gemini-3.1-pro-preview`, `gemini-3-flash-preview`; deprecated `gemini-2.5-pro` (routes to `gemini-3.8-flash`), `gemini-2.5-flash`, `gemini-4-argon` (cutoff 2026-12-15). Source: https://aistudio.google.com/docs/models. Verify with models.list; ADK docs still use alias `gemini-flash-latest`. Pricing and context not retrieved.
- [I] Keep model IDs in config (one table, env-overridable), not literals, because three vendors retire models on different clocks.

## 6. Cross-framework concerns for financial data

- PII in traces and logs:
  - OpenAI Agents SDK exports traces to OpenAI by default on Node; control with `OPENAI_AGENTS_DISABLE_TRACING=1`, `traceIncludeSensitiveData` off, or `setTraceProcessors` to a local or OTel processor. Fynvita tracing, if used, must run PII redaction before any processor. [F] tracing.mdx above.
  - Claude Agent SDK honors OTEL env; "Prompt text and tool inputs are not included in exports by default" and there are opt-in flags. [F] hosting page.
  - ADK trace and log behavior: unverified.
  - Do not put PII in JSON schemas for Anthropic structured outputs or strict tools: schemas are cached separately for up to 24 h. [F] retention page.
- Retention and ZDR:
  - OpenAI: data not used for training; abuse-monitoring logs 30 days default; Responses application state 30 days default; under ZDR `store` is forced false; `/v1/conversations`, `/v1/files`, `/v1/vector_stores`, `/v1/batches`, `/v1/agents` are not ZDR eligible. So `OpenAIConversationsSession` conflicts with ZDR. Source: https://developers.openai.com/api/docs/guides/your-data
  - Anthropic: conversation content not retained by default except Covered Models (Fable, Mythos) at 30 days; legacy ZDR by sales request per organization; Batch (29 days), Files, MCP connector, code execution, Agent Skills, Managed Agents not ZDR eligible; flagged content may be kept up to 2 years. Messages API, tool use, streaming, caching, structured outputs (qualified) are eligible. Source: retention page.
  - Gemini and ADK data retention terms: unverified (not fetched).
- Tool-call authorization [I, supported by docs above]: OpenAI tool guardrails skip hosted MCP and handoffs, and cannot undo side effects; Anthropic recommends the manual loop for approval gates; so enforce authorization in the port layer (user id from session, per-tool allowlist per agent, server-side `withAuth`/RBAC, human approval for money movement and trade orders), never inside framework prompts. Agent SDK needs per-tenant sandboxes if used.
- Cost controls [I]: cap iterations (`max_iterations` in Anthropic tool runner, `maxTurns` in Agent SDK, max turns in OpenAI `run`), per-user token budgets in the port, prompt caching (Anthropic cache reads at 5 to 10% of input price), Haiku/Luna-class models for routing, Batch for offline jobs (not ZDR). Agent SDK adds container cost (about $0.05 per hour per docs) but token cost dominates. [F] hosting page.
- Eval tooling: OpenAI Agents SDK has a Testing guide (`/guides/testing`, content unverified); `/v1/evals` is not ZDR eligible [F]. No vendor-neutral eval tool was researched. [I] Build golden-set evals at the port boundary (same inputs run through each adapter), which is framework independent.

## Decision inputs

| Question | Recommended answer | Confidence | Source |
|---|---|---|---|
| Run Claude Agent SDK on Vercel serverless? | No. It spawns a `claude` subprocess needing disk and ~1 GiB per session; use only in a separate container if ever | High | code.claude.com/docs/en/agent-sdk/hosting |
| Which Claude surface for web/mobile agents? | `@anthropic-ai/sdk` Messages API, tool runner for autonomous loops, manual loop for approval-gated tools | High | platform.claude.com tool-runner page; hosting page |
| Use OpenAI Agents SDK with Claude/Gemini models? | Not as primary path; AI SDK adapter is beta. Give each framework its native models | Medium-high | openai-agents-js ai-sdk.mdx |
| OpenAI Agents SDK on Vercel Node functions? | Yes on Node 22+; Edge not documented; call `forceFlush()` if tracing is on | Medium | agents-js README; tracing.mdx |
| OpenAI trace export for PII data | Disable (`OPENAI_AGENTS_DISABLE_TRACING=1`) or replace with `setTraceProcessors` to a redacting local processor; off entirely under ZDR | High | tracing.mdx |
| OpenAI Agents session store | Custom `Session` on Postgres with run-context tenant scoping; not MemorySession, not Conversations if ZDR | High | sessions.mdx; your-data guide |
| Google ADK in production on Vercel | Unverified. Spike first (Runner, persistent session service, cold start). Fallback: run ADK agents on Fly.io | Low | github.com/google/adk-js (no serverless statement) |
| openai 6 -> 7 risk | Low: Node 22 requirement; verify 6.x notes before bump | Medium | openai-node release v7.0.0 |
| @anthropic-ai/sdk 0.71 -> 1.x risk | Medium: API version 2026-10-21, beta header deprecation, stricter streamed tool JSON; run typecheck and tests | Medium | sdk-v1.0.0 release; CHANGELOG |
| @google/genai 1.50 -> 3.x risk | Medium: default `v1` API version for Gemini Dev API; set `apiVersion` explicitly; Node 22 | High | js-genai CHANGELOG 3.0.0 |
| plaid 41 -> 52 risk | Medium-high: new SDK architecture at 51 (legacy under `plaid/legacy`), investments type changes at 42 and 49, link/token removals; read 51.0.0 entry and unread changelog parts | Medium | plaid-node CHANGELOG |
| Plaid webhook verification | Implement ES256 JWT + `request_body_sha256` + 5-minute `iat` check on raw body | High | plaid.com webhook-verification |
| Anthropic default models | `claude-sonnet-5-5` general, `claude-haiku-5-5` routing, `claude-opus-5-5` hard cases; avoid Fable/Mythos if ZDR is required | High | platform.claude.com models overview; retention page |
| OpenAI and Gemini default model IDs | Use IDs in section 5 only after `models.list()` confirms them | Low-medium | developers.openai.com models; aistudio.google.com models |
| ZDR across vendors | Request ZDR from OpenAI and Anthropic before real user data; avoid Batch, Files, Conversations, Managed Agents, MCP connector; Gemini terms unverified | Medium | your-data guide; retention page |
| Where to enforce tool authorization | In the AgentRuntime port (per-agent tool allowlist, user-scoped tool context, human approval for money/trades), not per framework guardrails | Medium-high [I] | guardrails.mdx; tool-runner page |
| Eval approach | Framework-neutral golden sets run through each adapter at the port | Medium [I] | none (inference) |

## Gaps to close before building
1. ADK TypeScript sessions, Runner, deployment pages (adk.dev) and data-retention terms for Gemini API.
2. openai-node 6.x changelog entries and Plaid 51.0.0, 45, 46 entries and the unread half of that changelog.
3. Anthropic SDK 0.71 to 1.0 intermediate entries (0.72 to 0.121) beyond those cited.
4. OpenAI Agents MCP, streaming, testing guides; Vercel Edge support.
5. Confirm OpenAI and Gemini model IDs by listing them with real keys once Doppler is configured.
