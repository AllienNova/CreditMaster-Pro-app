# Current AI / agent architecture (as-is, 2026-12-11)

Scope: what the AI layer is today, read from source on branch `feat/uiux-review` (read-only).
Every claim carries `file:line` or the command that produced it. Importer counts come from a
resolver script that follows `@/` and relative imports across `src/`, `mobile-app/app`,
`mobile-app/src` and `scripts/` (method in `codebase-index.md` § Method).

## 0. Headline findings

| # | Sev | Finding | Evidence |
|---|-----|---------|----------|
| F1 | P1 | Direct vendor routing will fail the moment a vendor key is set. `ProviderRegistry.getProvider` routes by prefix but passes the AIML-style id (`anthropic/claude-4.5-sonnet`, `openai/gpt-5-pro`) unchanged to the vendor SDK; nothing strips the prefix or maps to vendor ids. A 404/400 is classed non-retryable, so `complete()` throws instead of falling back to AIML. Not exercised at runtime in this run. | `src/lib/ai/providers/registry.ts:63-67`, `openai-compatible-provider.ts:56`, `anthropic-provider.ts:47`, retry rule `openai-compatible-provider.ts:153-158`, `anthropic-provider.ts:187-190`, throw `src/lib/model-router.ts:473-474` |
| F2 | P1 | `AIOrchestrator` bypasses the registry and the fallback chain: it asks the router only for the primary model id and calls `AIMLService.chat` directly. All letter, credit-analysis, loan-strategy, compliance and consensus calls are AIML-only with no fallback. | `src/lib/ai-orchestrator.ts:193-194, 219, 267, 294, 336, 382, 458, 556, 624, 677, 732` |
| F3 | P1 | `POST /api/ai/consensus` is an open multi-model proxy: any signed-in user sends a raw prompt plus pass-through `options` to 3 models plus a synthesis call, with no rate limit, no credit charge, no length cap. No UI calls it. | `src/app/api/ai/consensus/route.ts:20-47`, `src/lib/ai-orchestrator.ts:660-738`; rate-limit grep in § 6 |
| F4 | P1 | The chat "action executor" reports success for actions it never performs: `create_goal` and `create_budget` build an in-memory object with `Date.now()` ids and return "Successfully created ..." without writing anything. | `src/lib/ai/action-executor.ts:162-182` (comment "For now, return a mock successful result"), `:186-222` |
| F5 | P2 | Six modules named "AI" call no model at all (rule engines): `AIDisputeAnalyzer` (header claims "Uses LLMs"), `StudentLoanAIEngine`, `student-loan-agent/*`, `ProactiveAlertEngine`, `weekly-summary-service`, `social-proof-nudges-service`. | `src/lib/credit-repair/ai-dispute-analyzer.ts:1-5, 267-300`; grep for model calls returned none (§ 3.6) |
| F6 | P2 | Three execution paths that do not share retry, cost or logging: (a) `ModelRouter.complete` via registry, (b) `AIMLService.chat` direct, (c) raw `fetch` to AIML in trading `BaseAgent`, plus (d) direct `openai` SDK in the tax vision provider. | § 1 table |
| F7 | P2 | No native tool calling, no JSON-schema/structured-output mode, and no token streaming anywhere in runtime code. Only the trading agents validate model output with Zod. | grep `tool_choice|tools:\s*\[|response_format|json_schema` over `src/lib src/app/api` (non-test) returned only trading schema hits; `src/app/api/chat/financial/route.ts:143` ("Future: Use ReadableStream ...") |
| F8 | P2 | Env names differ from the owner's decision: Google provider reads `GOOGLE_API_KEY`, not `GEMINI_API_KEY`. `@google/genai` is a devDependency but is statically imported by a runtime provider. | `src/lib/ai/providers/google-provider.ts:7, 22, 28`; `src/lib/config/env-validation.ts:111`; `package.json:100-102` |
| F9 | P2 | Tax documents (W-2, 1099, which carry SSNs) are sent as images to OpenAI `gpt-4o` through a separate client with its own key lookup, outside the router and outside `redactPII`. Vendor data-retention terms unverified. | `src/lib/tax/documents/providers/openai-vision-provider.ts:8, 189-211, 266`; route `src/app/api/tax/documents/upload/route.ts:27, 71` |
| F10 | P3 | `TaskType.IMAGE_GENERATION` lists `flux-pro`, `stable-diffusion-xl`, `imagen-4.0-ultra` and `AIMLService.generateImage` defaults to `flux-pro`, which contradicts `.claude/rules/03-image-generation.md` (Nano Banana only). No caller today. | `src/lib/model-router.ts:164-168`, `src/lib/aiml-service.ts:150-152` |
| F11 | P3 | Two parallel chat-session stores: `chat_sessions`/`chat_messages` (financial-chat-engine) and `financial_chat_sessions`/`financial_chat_messages` (chat-db-service used by chat-engine). | `src/lib/ai/financial-chat-engine.ts:65, 178, 513`; `src/lib/ai/chat-db-service.ts:134, 340` |
| F12 | P2 | `POST /api/trading/agents` passes `additionalContext` (untyped object from the body) into the agent context with no schema, and has no rate limit; every call can trigger up to `maxRetries+1` paid LLM calls. | `src/app/api/trading/agents/route.ts:124-188`, retry loop `src/lib/trading/agents/base-agent.ts:128-195` |

Nothing in the AI layer places trades, moves money or mails letters (§ 3). The only money-adjacent
side effect is credit deduction on letter generation (`src/app/api/disputes/generate/route.ts:228, 258, 442, 465`).

## 1. LLM call sites

### 1.1 Primitives (the only modules that talk to a model endpoint)

| Module | Transport | Endpoint / key | Notes |
|---|---|---|---|
| `src/lib/aiml-service.ts` | `openai` SDK with `baseURL` | AIML gateway, `AIML_API_KEY` (`:54`, `:71-72`) | `chat`, `chatStream`, `generateImage`, `createEmbedding`, `transcribe`, `generateSpeech`, `moderate` (`:85-274`). Errors rewrapped as `Error` (`:103-105`). Singleton `getAIMLService` (`:304`). |
| `src/lib/ai/providers/openai-compatible-provider.ts` | `openai` SDK | base for OpenAI (`openai-provider.ts:12-14`, `OPENAI_API_KEY`), DeepSeek (`deepseek-provider.ts:12-14`), Mistral | Non-streaming + streaming; `ProviderError.retryable` on 429/5xx/timeout (`:153-158`). |
| `src/lib/ai/providers/anthropic-provider.ts` | `@anthropic-ai/sdk` `messages.create` | `ANTHROPIC_API_KEY` (`:24-33`) | Sends both `temperature` and `top_p` (`:48-50`); default model `claude-3-5-sonnet-20241022` (`:47`). |
| `src/lib/ai/providers/google-provider.ts` | `@google/genai` `models.generateContent[Stream]` | `GOOGLE_API_KEY` (`:22-28`) | System messages folded into `systemInstruction` (`:92-108`). |
| `src/lib/ai/providers/aiml-provider.ts` | wraps `AIMLService` | AIML | Catch-all (`registry.ts:37, 70`). |
| `src/lib/trading/agents/base-agent.ts` | raw `fetch` | `${AIML_API_URL}/chat/completions`, `AIML_API_KEY` (`:219-280`) | Comment says placeholder until "Task B4" model registry (`:134, 216-217`). Cost = `tokens * 0.000002` (`:279`). |
| `src/lib/trading/ai/provider-fallback.ts` | `fetch` per provider (aiml, anthropic, openai, xai) | `:79-103`, `callProvider` `:217` | Dead: 0 non-test importers (§ 5). |
| `src/lib/tax/documents/providers/openai-vision-provider.ts` | `openai` SDK direct | `OPENAI_API_KEY` (`:189-193`), model `gpt-4o` (`:211, 267, 327`) | Also Google Vision (`google-vision-provider.ts:49`, `GOOGLE_VISION_API_KEY`) and Landing AI providers (OCR, not LLM). |
| `src/lib/monitoring/service-probes.ts` | `openai` SDK | AIML base URL (`:46`), `models.list()` (`:130`) | Health probe only; used by `src/app/api/admin/health/route.ts`. |
| `scripts/assets/lib/gemini.ts` | `@google/genai` | build-time asset pipeline | Not runtime. |

### 1.2 Consumers (who calls a primitive)

Through `ModelRouter.complete(taskType, …)` (registry path, fallback on retryable errors):

| Consumer | TaskType | Lines |
|---|---|---|
| `src/app/api/ai/chat/route.ts` | GENERAL_CHAT | `:53-55` |
| `src/lib/ai/chat-engine.ts` | GENERAL_CHAT | `:407-422` |
| `src/lib/ai/intent-recognizer.ts` | QUICK_RESPONSE | `:174` |
| `src/lib/ai/entity-extractor.ts` | QUICK_RESPONSE | `:223` |
| `src/lib/ai/financial-chat-engine.ts` | FINANCIAL_ADVICE | `:217, 262` |
| `src/lib/ai/financial-coach.ts` | GENERAL_CHAT, FINANCIAL_ADVICE | `:209, 250, 307, 642` |
| `src/lib/credit/services/DisputeLetterGenerator.ts` | DISPUTE_GENERATION | `:326` (dead, § 5) |
| `src/lib/financial/bill-negotiator.ts` | FINANCIAL_ADVICE | `:244` |
| `src/lib/financial/budget-optimizer.ts` | FINANCIAL_ADVICE | `:321` |
| `src/lib/financial/debt-strategy-engine.ts` | FINANCIAL_ADVICE | `:352` |
| `src/lib/financial/debt-strategy-optimizer.ts` | FINANCIAL_ADVICE | `:302` |
| `src/lib/financial/goal-planner.ts` | FINANCIAL_ADVICE | `:479` |
| `src/lib/financial/recommendation-engine.ts` | FINANCIAL_ADVICE | `:122` |
| `src/lib/financial/savings-optimizer.ts` | FINANCIAL_ADVICE | `:885, 1003, 1282, 1489` |
| `src/lib/financial/smart-budget-engine.ts` | REASONING, FINANCIAL_ADVICE | `:718, 1082` |
| `src/lib/financial/smart-insights-engine.ts` | REASONING | `:681` |
| `src/lib/financial/transaction-categorizer.ts` | QUICK_RESPONSE | `:739, 820` (test-only importers) |
| `src/lib/investments/ai-stock-analyst.ts` | REASONING | `:1609` |

Through `AIMLService` directly (no registry, no fallback chain):

| Consumer | Lines |
|---|---|
| `src/lib/ai-orchestrator.ts` (all methods) | `:193-194, 267, 336, 382, 458, 556, 624, 677, 732, 812` |
| `src/lib/investments/signal-generator.ts` (3-model fan-out: `anthropic/claude-4.5-sonnet`, `openai/gpt-4o-mini`, `deepseek/deepseek-r1`) | `:217, 256-310, 797-815` |
| `src/lib/trading/engines/llm-trading-engine.ts` | `:246, 697` (dead, § 5) |
| `src/app/api/voice/synthesize/route.ts` (TTS) | `:15, 75-76` |

## 2. Provider registry and model selection

1. Caller picks a `TaskType` (21 values, `src/lib/model-router-types.ts:11-40`).
2. `ModelRouter.modelMap` maps each TaskType to an ordered chain of 2-3 AIML-style ids
   (`src/lib/model-router.ts:63-196`), e.g. DISPUTE_GENERATION = claude-4.5-sonnet, gpt-5-pro, gpt-4o
   (`:65-69`); FINANCIAL_ADVICE = claude-4.5-sonnet, gpt-5-pro, gemini-2.5-pro (`:89-93`).
   `modelInfo` carries context window and `costTier` (`:199-280`), used only by `selectModel` /
   `getModelsByCostTier` (`:361-420`), which have no runtime caller found.
3. `complete()` walks the chain (`:441-481`). For each id, `ProviderRegistry.getProvider` takes the
   prefix before `/` and returns the direct provider if its key is present, else AIML
   (`registry.ts:58-71`). `forceAimlFallback` exists but nothing sets it (`registry.ts:27, 59`).
4. On a `ProviderError` with `retryable=true` it moves to the next model; otherwise it throws
   (`model-router.ts:466-475`). The normalized result is cast back to the OpenAI type (`:488-492`).
5. Legacy path: if an `AIMLService` was injected, `complete()` uses only the primary model on AIML
   (`:447-450`).

Separately, trading agents hard-code `defaultModel: "gpt-4o-mini"` per agent (grep of
`src/lib/trading/agents/*-agent.ts`) and call AIML by raw fetch. The trading-specific
`model-registry.ts` / `provider-fallback.ts` / `degradation-manager.ts` (1,062 LoC) were built for
that ("Task B4") but are never wired in.

There is no per-user or per-tier model selection, no budget-aware routing, and no persisted usage
or cost ledger for LLM calls outside `trading_agent_logs`.

## 3. Agents and AI engines

Legend: **LLM** = calls a model. **Writes** = DB writes or external side effects. "Validation" =
how model output is checked.

### 3.1 Trading agents (`src/lib/trading/agents/*`, LLM)

- **Shape**: abstract `TradingAgent<T>` (`base-agent.ts:54`) with `buildPrompt` / `parseResponse`
  (`:77-80`) and seven subclasses: sentiment, news_impact, earnings_analysis, regime_confirmation,
  risk_narrative, signal_explainer, consensus_arbiter. Single-shot prompt → JSON.
- **Inputs**: `AgentContext` (symbol, userId, operatingMode, price, signal fields, free-form
  `additionalContext`) built in `src/app/api/trading/agents/route.ts:156-176`.
- **Tools/actions**: none. No order placement. Side effect: insert into `trading_agent_logs`
  (`base-agent.ts:362, 393`), service-role client, fire-and-forget (`:120, 166, 182, 206`).
- **Validation**: Zod `responseSchema.safeParse` (`:150-168`), schemas in `agent-schemas.ts`.
- **Errors**: retry with exponential backoff (`:183-191`), in-memory circuit breaker per instance
  (`:288-340`; instances are created per request in the route, so the breaker never accumulates
  across requests, `route.ts:179`). Timeout via `AbortController` (`:231`).
- **Cost/tracing**: token count from `usage`, cost estimate `* 0.000002` (`:270-279`).
- **Consensus arbiter**: consumes other agents' outputs passed in context (fan-in), not a runtime
  handoff.
- **Invoked by**: `POST /api/trading/agents` (`route.ts:124`). Mobile `mobile-app/app/trading/agents.tsx:448`
  only GETs logs; no UI found that POSTs.
- **Tests**: 9 test files under `src/lib/trading/agents/__tests__` + route test.

### 3.2 Chat and coaching (`src/lib/ai/*`)

| Engine | LLM | Inputs | Tools / writes | Validation | Error handling | Invoked by |
|---|---|---|---|---|---|---|
| `financial-chat-engine.ts` (1,618 LoC) | yes, FINANCIAL_ADVICE `:217, 262` | user message + financial context pulled from `profiles`, `financial_goals`, `investment_holdings`, `user_risk_settings` (`:746-1005`) | writes `chat_sessions`, `chat_messages` (`:65, 513`) | `JSON.parse` of model output (`:571`) | sanitizer `src/lib/aiml/sanitizer.ts` on input (`:211-212`); catch + fallback | `/api/chat/financial*` (4 routes) ← web `src/components/chat/ChatInterface.tsx` (mounted by `src/app/(dashboard)/chat/page.tsx:11-27`), `src/hooks/use-chat-queries.ts`; mobile `mobile-app/app/financial-intelligence/chat.tsx:74-181` |
| `chat-engine.ts` + `intent-recognizer.ts` + `entity-extractor.ts` + `action-executor.ts` | yes (3 calls per turn: intent `:174`, entities `:223`, reply `chat-engine.ts:407`) | message + session from `chat-db-service.ts` | intent → `ActionExecutor.execute` (`chat-engine.ts:136-157`); 8 action types (`action-executor.ts:31-52`); create_goal/create_budget are mocks (F4); session writes `financial_chat_*` | `JSON.parse`, no schema | regex/rule fallback when the model fails | `/api/ai/chat/message`, `/api/ai/chat/sessions*`; no UI caller found |
| `financial-coach.ts` | yes `:209, 250, 307, 642` | financial snapshot | none found (0 writes) | `JSON.parse` x4, no schema | one fallback path | `/api/ai/financial-coach/{advice,analyze,plan}` ← mobile `financial-intelligence/ai-coach.tsx:57,133`, `src/services/api/coachReplyAdapter.ts`; web `src/components/financial/AIFinancialCoach.tsx` |
| `/api/ai/chat` route | yes GENERAL_CHAT | messages | none | none | rate limited | web `src/components/aiml/AIChat.tsx:62` (on `src/app/ai-tools/page.tsx`), `src/app/dashboard/chat/page.tsx:50`, `src/components/voice-assistant/VoiceAssistant.tsx:75` (mounted globally in `src/app/providers.tsx`) |
| `proactive-alert-engine.ts` (1,113) | no | Supabase reads | — | — | — | 0 importers (dead) |
| `weekly-summary-service.ts` (905), `social-proof-nudges-service.ts` (489) | no | Supabase | — | — | — | 0 importers (dead) |

### 3.3 Credit repair and letters

| Module | LLM | Output / writes | Validation | Invoked by |
|---|---|---|---|---|
| `AIOrchestrator.generateDisputeLetterBody` / `generateStrategyLetterBody` (`ai-orchestrator.ts:291-389`) | yes, DISPUTE_GENERATION primary only via AIML | letter body; route signs with profile identity and deducts credits (`disputes/generate/route.ts:228-271, 442-478`); "files nothing" (`:10`) | input Zod (`route.ts:144, 282, 363`); output only non-empty check (`ai-orchestrator.ts:343, 389`); user text through `redactPII` (`:311-317, 366`) | `POST /api/disputes/generate` ← mobile `src/services/api/disputes.ts:255-290` (dispute create/strategy/template screens) |
| `AIOrchestrator.reviewCompliance` (`:585-644`) | yes, LEGAL_COMPLIANCE | review object | `JSON.parse` + `ComplianceReviewSchema.safeParse` (`:637-644`) | optional flag in disputes/generate (`route.ts:245-246`) |
| `AIOrchestrator.generateGoodwillLetterBody` (`:216-277`) | yes, DOCUMENT_GENERATION | letter body | non-empty check | `credit-repair/negotiation-service.ts:62` ← `/api/credit-repair/goodwill` ← web `GoodwillLetterGenerator.tsx:92`, `src/app/credit/goodwill-letters/page.tsx:131`; mobile `credit-repair/goodwill.tsx`, `src/services/api/creditRepair.ts:32` |
| `AIOrchestrator.analyzeCreditReport` (`:402-474`) | yes, CREDIT_ANALYSIS | JSON | `JSON.parse` only | `/api/credit/analyze` ← web `CreditAnalyzer.tsx:41` (`/ai-tools`) |
| `credit-repair/ai-dispute-analyzer.ts` | **no** (F5) | strategies, score-impact estimate text (`:660-664`) | n/a | `/api/financial/{credit-repair,disputes}/ai-strategy`, `/api/financial/credit-builder/ai-roadmap` ← `AICreditRepairStrategy.tsx`, `AIDisputeStrategy.tsx`, `AICreditRoadmap.tsx` |
| `credit/services/DisputeLetterGenerator.ts` | yes `:326` | — | none | 0 importers (dead) |

No code mails letters: no Lob/PostGrid/Click2Mail client exists; matches for "certified mail" are
prose (grep in § 5 method).

### 3.4 Student loans

- `AIOrchestrator.generateLoanStrategy` (`ai-orchestrator.ts:486-572`): LLM, `JSON.parse` only;
  `/api/student-loans/strategy` ← web `LoanStrategyCalculator.tsx:102` on `/ai-tools`.
- `src/lib/student-loan-ai-engine.ts` (`StudentLoanAIEngine`, `:40`): **no LLM**; used by
  `/api/ai/{recommend-strategy,orchestrate,create-workflow,predict-outcomes}` ← web
  `src/app/ai-strategies/page.tsx:17, 50`.
- `src/lib/student-loan-agent/{StrategyEngine,FederalRegulationEngine}.ts` + `regulations.json`:
  **no LLM**, client-side, imported by `src/app/student-loan-agent/page.tsx`.

### 3.5 Investments, tax, voice

| Module | LLM | Writes | Validation | Invoked by |
|---|---|---|---|---|
| `investments/signal-generator.ts` | yes, 3 models in parallel + insights (`:256-310, 797`) | inserts `trading_signals` (`:1187`) | `JSON.parse` per model in try/catch (`:262-310`) | `/api/investments/signals*` (5 routes) ← web `src/app/investments/signals/page.tsx:317, 674`; mobile `investments/signals.tsx:118` |
| `investments/ai-stock-analyst.ts` (2,426) | yes REASONING `:1609` | 3 write sites | `JSON.parse` + `parseAIResponse` (`:1620`) | `/api/investments/analyze/[symbol]*` (5 routes) ← web `StockAnalysisView.tsx:29`, `src/hooks/useStockAnalysis.ts:148, 173`, `src/app/investments/research/page.tsx:186` |
| `tax/documents/providers/openai-vision-provider.ts` | yes, gpt-4o vision | via `TaxDocumentProcessor` | parse of model JSON | `POST /api/tax/documents/upload` (`route.ts:71`) ← web `TaxDocumentUpload.tsx:133` on `/tax/documents` |
| `/api/voice/synthesize` | TTS via AIML (`:75-76`) | none | n/a | no rate limit found |

### 3.6 Financial engines (LLM as an optional enrichment)

`bill-negotiator`, `budget-optimizer`, `debt-strategy-engine`, `debt-strategy-optimizer`,
`goal-planner`, `recommendation-engine`, `savings-optimizer`, `smart-budget-engine`,
`smart-insights-engine`, `spending-analyzer` compute deterministically and call
`ModelRouter.complete` for narrative or recommendations (lines in § 1.2). Each parses with
`JSON.parse` and no schema (e.g. `smart-budget-engine.ts`, `bill-negotiator.ts`: 1 `JSON.parse`,
0 `safeParse`). Routes and screens: § 1.2 importers listed in `codebase-index.md`; notable UI
callers are mobile `financial-intelligence/{smart-budget,bill-negotiator,debt-payoff,index}.tsx`
and web `SmartBudgetManagement.tsx`, `BillNegotiationAssistant.tsx`, `AIInsightsPanel.tsx`,
`DebtPayoffPlanner.tsx`.

## 4. Flowchart

```mermaid
flowchart LR
  subgraph Clients
    WEB[Web pages/components]
    MOB[Mobile screens]
  end
  subgraph Routes[API routes, withAuth]
    R1[/api/chat/financial*/]
    R2[/api/ai/chat, /api/ai/chat/message/]
    R3[/api/ai/financial-coach/*/]
    R4[/api/disputes/generate, /api/credit-repair/goodwill/]
    R5[/api/credit/analyze, /api/student-loans/strategy, /api/ai/consensus/]
    R6[/api/investments/signals*, /analyze/*/]
    R7[/api/trading/agents/]
    R8[/api/tax/documents/upload/]
    R9[/api/financial/* budgets, bills, savings, insights/]
  end
  WEB --> R1 & R2 & R3 & R4 & R5 & R6 & R8 & R9
  MOB --> R1 & R3 & R4 & R6 & R9
  MOB -. GET logs only .-> R7
  R1 --> FCE[financial-chat-engine]
  R2 --> CE[chat-engine] --> IR[intent-recognizer] & EE[entity-extractor] & AX[action-executor: mock writes]
  R3 --> FC[financial-coach]
  R9 --> FIN[10 financial engines]
  R4 --> ORCH[AIOrchestrator]
  R5 --> ORCH
  R6 --> SG[signal-generator] & SA[ai-stock-analyst]
  R7 --> TA[TradingAgent x7]
  R8 --> TAX[OpenAIVisionProvider]
  FCE & CE & IR & EE & FC & FIN & SA --> MR[ModelRouter.complete]
  MR --> REG[ProviderRegistry by prefix]
  REG --> OAI[OpenAI/DeepSeek/Mistral via openai SDK]
  REG --> ANT[Anthropic SDK]
  REG --> GOO[@google/genai]
  REG --> AIMLP[AIMLProvider]
  ORCH -- getModel + chat, no fallback --> AIML[AIMLService]
  SG --> AIML
  AIMLP --> AIML
  TA -- raw fetch --> AIMLAPI[(AIML gateway)]
  AIML --> AIMLAPI
  TAX -- openai SDK --> OPENAI[(api.openai.com)]
  TA -. insert .-> DB[(trading_agent_logs)]
  SG -. insert .-> DB2[(trading_signals)]
  ORCH -. via route .-> CR[(credit deduction)]
```

## 5. Dead or quarantined AI code (non-test importers = 0)

| Module | LoC | Evidence |
|---|---|---|
| `src/lib/trading/ai/{model-registry,provider-fallback,degradation-manager}.ts` | 1,062 | importer script: `trading/ai prod=0 tests=3` |
| `src/lib/trading/engines/llm-trading-engine.ts` | 1,069 | only re-exported by `src/lib/trading/index.ts:70-79`; grep for `LLMTradingEngine|llmTradingEngine` outside the file and barrel: none |
| `src/lib/ai/proactive-alert-engine.ts` | 1,113 | `prod=0 tests=0` |
| `src/lib/ai/weekly-summary-service.ts` | 905 | `prod=0 tests=0` |
| `src/lib/ai/social-proof-nudges-service.ts` | 489 | `prod=0 tests=0` |
| `src/lib/credit/services/DisputeLetterGenerator.ts` | 407 | `prod=0 tests=0` |
| `src/lib/financial/transaction-categorizer.ts` (LLM parts) | — | `prod=0 tests=2` |
| `ModelRouter.selectModel` / `getModelsByCostTier` | — | no runtime caller found by grep |
| `/api/ai/consensus`, `/api/ai/chat/message`, `/api/ai/chat/sessions*` | — | reachable routes with no UI caller (grep of `src/app src/components src/hooks mobile-app`) |

## 6. Gating on AI routes

Grep of `checkRateLimit|rateLimit|deductCredits|checkSufficientCredits` per route (non-test):
rate-limited or credit-gated: `/api/ai/chat`, `/api/ai/financial-coach/{advice,analyze,debt-strategy,plan}`,
`/api/chat/financial`, `/api/disputes/generate`, `/api/financial/budgets/{adjust,analyze,generate,predict}`,
`/api/investments/analyze/[symbol]/{fundamental,recommendation,sentiment,technical}`,
`/api/investments/signals*`. **No hit**: `/api/ai/consensus`, `/api/credit/analyze`,
`/api/student-loans/strategy`, `/api/voice/synthesize`, `/api/trading/agents`,
`/api/investments/analyze/[symbol]` (base), `/api/credit-repair/goodwill`, `/api/ai/chat/message`.
All of them use `withAuth`.

## 7. AgentRuntime port inputs

### 7.1 What the existing agents actually use (derived from code)

| Capability | Used today by | Evidence | Port requirement |
|---|---|---|---|
| Single-shot run, text out | every engine | § 1.2 | `run(agent, input) → {text, usage, model, provider}` |
| Structured output | trading agents (Zod), compliance review (Zod); ~20 others hand-parse JSON | `base-agent.ts:150`, `ai-orchestrator.ts:642` | `run<T>(…, {outputSchema: ZodType<T>})` returning validated `T` or a typed `ValidationError`; adapters may use native JSON-schema modes |
| Multi-model fan-out + synthesis | `getConsensus`, signal-generator | `ai-orchestrator.ts:674-738`, `signal-generator.ts:256-310` | `runParallel([...])` or a composite agent; per-branch failure tolerated |
| Fan-in arbitration | consensus-arbiter agent | `consensus-arbiter-agent.ts` | expressible as agent-as-tool or handoff; not a runtime handoff today |
| Tools / actions | chat-engine `ActionExecutor` (8 intents, routed by an LLM intent classifier, not native tool calling) | `chat-engine.ts:136-157`, `action-executor.ts:31-52` | `tools: ToolDef[]` with Zod params, an `effect` class (`read` / `write` / `money` / `external`) and a confirmation hook for anything not `read` |
| Session memory | two chat stores | F11 | `SessionStore` port (load/append/trim) backed by one Supabase table pair |
| Streaming | none (TODO) | `src/app/api/chat/financial/route.ts:143` | `stream(...)` → async iterable of deltas; providers already expose `chatStream` (`types.ts:89-93`) |
| Fallback | router chain (registry path only) | `model-router.ts:459-481` | runtime-level fallback across adapters, retry classification shared by all paths |
| Tracing | `trading_agent_logs` only | `base-agent.ts:393` | per-run trace id, spans per model/tool call, exported to one sink |
| Cost accounting | rough estimate in trading only | `base-agent.ts:279` | per-call `{inputTokens, outputTokens, costUsd}` from a price table, attributable to `userId` and feature, enforceable as a per-user budget |
| Input hygiene | `redactPII` (orchestrator), `sanitizeUserInput` (financial chat) | `ai-orchestrator.ts:18`, `financial-chat-engine.ts:39` | pre-call guardrail hook on the port, applied uniformly |
| Multimodal input | tax vision (images) | `openai-vision-provider.ts:210` | `input` accepts image/file parts |

Minimal interface implied (names illustrative, not existing code):

```ts
interface AgentRuntime {
  run<T>(spec: AgentSpec<T>, input: AgentInput, ctx: RunContext): Promise<RunResult<T>>;
  stream(spec: AgentSpec<string>, input: AgentInput, ctx: RunContext): AsyncIterable<RunEvent>;
}
// AgentSpec: id, instructions, model policy (TaskType chain), tools[], outputSchema?, handoffs?[]
// RunContext: userId, sessionId?, traceId, budget, guardrails
// RunResult: output: T, usage {in,out,costUsd}, model, provider, toolCalls[], traceId
```

### 7.2 Framework candidates per agent (hypothesis)

Vendor capability references (not verified against installed packages; none of the three agent
SDKs is installed per `BRIEF.md`): OpenAI Agents SDK JS (agents, handoffs, tools, Zod output types,
sessions, built-in tracing) https://openai.github.io/openai-agents-js/ ; Anthropic TS SDK tool
runner https://docs.claude.com/en/api/sdks/typescript and Claude Agent SDK
https://docs.claude.com/en/api/agent-sdk/overview ; Google ADK (LLM, sequential, parallel and loop
agents) https://google.github.io/adk-docs/ .

| Agent | Shape today | Candidate (hypothesis) | Reason |
|---|---|---|---|
| Trading agents x7 + consensus arbiter | short JSON calls, Zod schemas, fan-in | OpenAI Agents SDK | specialist agents plus an arbiter maps to agents-as-tools or handoffs; Zod output types match existing `agent-schemas.ts` |
| Financial chat (financial-chat-engine) + chat-engine/ActionExecutor | multi-turn, session, intent→action, needs real tools with confirmation | Claude tool runner | longest tool loop in the codebase once intents become native tools; write tools need confirm gates |
| Dispute, strategy, goodwill letters + compliance review | long-form legal writing then a reviewer pass | Claude | router already ranks Claude first for DISPUTE_GENERATION and DOCUMENT_GENERATION (`model-router.ts:65-69, 137-141`) |
| Tax document extraction | image in, structured fields out | Google ADK (Gemini) | multimodal document input; Gemini already listed for DOCUMENT_OCR (`model-router.ts:124-127`) |
| Signal generator 3-model consensus, `getConsensus` | parallel fan-out + synthesis | Google ADK parallel agent, or port-level `runParallel` | parallel-then-merge shape; keep vendor-diverse branches |
| Credit analysis, loan strategy, financial coach, 10 financial engines | one-shot JSON enrichment | any adapter; default to the cheapest that passes schema evals | no loop, no tools; value is in structured output validation |
| Rule engines named "AI" (F5) | no model | none | out of scope for the runtime unless a model is added deliberately |
