# Codebase index for program 2026-12-11 (AI runtime, trading, credit repair, Plaid, dogfood)

Read-only map, 2026-12-11, branch `feat/uiux-review`. Companion to `current-architecture.md`.

## Method

- LoC: `find <dir> -name '*.ts' -o -name '*.tsx'`, excluding `__tests__` and `*.test.*`, piped to `wc -l`.
- Test files: count of `*.test.ts(x)` under the directory. Tests in `src/lib/__tests__/` (e.g.
  `model-router.test.ts`, `ai-orchestrator.test.ts`, `student-loan-ai-engine.test.ts`) are not
  counted against their module dir; the importer column covers them.
- Importers: a Python resolver that follows `@/` and relative imports (incl. `jest.mock`) across
  `src/`, `mobile-app/app`, `mobile-app/src`, `scripts/`. "prod" = non-test importers outside the module.
- Totals: `find src/app/api -name route.ts | wc -l` = 362; `find src/app -name page.tsx | wc -l` = 203;
  mobile screens (`mobile-app/app/**/*.tsx` minus `_layout.tsx`) = 233; `ls src/lib | wc -l` = 80.
  These differ from CLAUDE.md § 3 (284 routes, 199 pages), which is stale.

## Entry points

| Entry | Path | Notes |
|---|---|---|
| Web middleware | `src/middleware.ts` (374) | FND-001 deny-by-default is flag-gated (CLAUDE.md banner) |
| Route auth guard | `src/lib/auth/api-guard.ts` (346) | `withAuth`; every AI route in scope uses it |
| API routes | `src/app/api/**/route.ts` (362) | AI routes listed in `current-architecture.md` § 3, § 6 |
| Web shell | `src/app/providers.tsx` | mounts `VoiceAssistant` globally (calls `/api/ai/chat`) |
| Mobile shell | `mobile-app/app/_layout.tsx` | expo-router; nav map `mobile-app/src/navigation/primary-nav.ts` |
| LLM entry (router) | `src/lib/model-router.ts` (515) `getModelRouter().complete()` | registry path |
| LLM entry (gateway) | `src/lib/aiml-service.ts` (318) `getAIMLService()` | direct AIML path |
| Agent entry | `src/lib/ai-orchestrator.ts` (854) `getAIOrchestrator()` | letters, analysis, consensus |
| Trading agents | `POST /api/trading/agents` → `src/lib/trading/agents/index.ts` factories | |
| Dogfood tooling | `scripts/dogfood-sweep.mjs`, `scripts/dogfood-sweep-sharded.sh`, `scripts/mobile-render-sweep.mjs` | prior program, per BRIEF |
| Env checks | `src/lib/config/env-validation.ts` (AI keys `:104-120`), `scripts/check-env.js` | |

## Module map

| Path | Responsibility | LoC | Test files | Prod importers |
|---|---|---:|---:|---|
| `src/lib/aiml-service.ts` | AIML gateway client (chat, stream, image, embed, STT, TTS, moderation) | 318 | (12 importing tests) | 12 |
| `src/lib/model-router.ts` + `model-router-types.ts` | TaskType → model chain; `complete()` with fallback | 572 | (14) | 21 |
| `src/lib/ai/providers/` | `AIProvider` adapters: OpenAI-compatible (OpenAI, DeepSeek, Mistral), Anthropic, Google, AIML; prefix registry | 1,004 | 1 | 1 (`model-router.ts`) |
| `src/lib/ai-orchestrator.ts` | letters, credit analysis, loan strategy, compliance review, consensus | 854 | (9) | 5 |
| `src/lib/ai/` (all) | chat engines, coach, intent/entity, action executor, session DB, prompts, rule-based alert/summary/nudge services | 11,189 | 4 (+ route tests) | varies |
| `src/lib/aiml/sanitizer.ts` | prompt-input sanitizer | 88 | 2 | financial-chat-engine |
| `src/lib/trading/agents/` | `TradingAgent` base + 7 agents, Zod schemas | 2,239 | 9 | 1 route (+ dead `trading/ai`) |
| `src/lib/trading/ai/` | trading model registry, provider fallback, degradation manager | 1,062 | 3 | 0 (dead) |
| `src/lib/trading/engines/` | incl. `llm-trading-engine.ts` (1,069) | 4,019 | 1 | barrel only |
| `src/lib/trading/` (all) | PCTT (7,314), risk (5,118), brokers (2,645), realtime, ISE, compliance | 54,755 | 103 | many |
| `src/lib/credit-repair/` | dispute service, rule-based `ai-dispute-analyzer`, repair strategy, goodwill, negotiation, mailing identity | 7,127 | 17 | many |
| `src/lib/credit-bureau/` | bureau integration, dispute addresses | 7,143 | 8 | |
| `src/lib/disputes/` | advanced dispute strategies | 2,696 | 7 | |
| `src/lib/credit-builder/` | roadmap (uses ai-dispute-analyzer) | 2,120 | 2 | |
| `src/lib/student-loan-ai-engine.ts` | rule-based loan strategy engine (no LLM) | 392 | (5) | 4 routes |
| `src/lib/student-loan-agent/` | client-side regulation + strategy engine, `regulations.json` | 279 | 1 | 1 page |
| `src/lib/tax/documents/` | OCR/vision processor: OpenAI vision, Google Vision, Landing AI | 2,782 | 0 | 3 |
| `src/lib/investments/` | `ai-stock-analyst` (2,426), `signal-generator` (1,729), analytics | 25,518 | 25 | 10 routes |
| `src/lib/financial/` | budgets, bills, debt, savings, goals, insights engines; Plaid services | 48,479 | 63 | many |
| `src/lib/credits/` | credit ledger (`deductCredits`, `checkSufficientCredits`) | 462 | 3 | letter routes |
| `src/lib/commerce/` | payments, payouts, affiliate | 7,687 | 14 | |
| `src/lib/compliance/` | GDPR/CCPA, PII | 1,714 | 8 | |
| `src/lib/security/` | input validation, `redactPII`, rate limiting | 3,910 | 18 | |
| `src/lib/auth/` | auth services, `api-guard` | 4,972 | 8 | |
| `src/lib/plaid/` | `open-plaid-link.ts` (client) | 152 | 1 | |
| Plaid server | `src/lib/financial/plaid-{client,service,enrich-service,income-service}.ts`, `src/app/api/financial/plaid/*` | n/m | n/m | `plaid` SDK importers: 5 lib files + 1 route |
| `src/lib/monitoring/service-probes.ts` | provider health probes (AIML `models.list`) | 200 | 2 | admin health page + route |
| `src/app/api/` | all routes | 46,004 | 374 | — |
| `mobile-app/app/` | 233 screens | 118,030 | 0 in dir | — |
| `mobile-app/src/` | stores, services/api adapters, components | 42,704 | 159 | — |

n/m = not measured in this run.

## Hotspots (size, centrality or risk)

1. `src/lib/model-router.ts` (21 prod importers): any change to `complete()` or the model map hits
   every financial engine and chat. Prefix-to-vendor-id bug lives in the registry it calls (F1).
2. `src/lib/ai-orchestrator.ts`: money-adjacent (letter routes deduct credits) and legal-adjacent
   (dispute letters); AIML-only, no fallback (F2); hosts the ungated `getConsensus` (F3).
3. `src/lib/investments/ai-stock-analyst.ts` (2,426) and `signal-generator.ts` (1,729): largest AI
   files; signal-generator writes `trading_signals` and bypasses the router.
4. `src/lib/ai/financial-chat-engine.ts` (1,618): the chat both apps actually use; session memory,
   reads holdings/goals/risk settings; no output schema.
5. `src/lib/trading/agents/base-agent.ts`: raw fetch to AIML, per-request circuit breaker, rough cost.
6. `src/app/api/disputes/generate/route.ts`: three modes, credits, Zod inputs; mobile dispute screens
   depend on it (another session has uncommitted mobile dispute changes; see git status).
7. `src/lib/tax/documents/providers/openai-vision-provider.ts`: SSN-bearing images to a vendor; 0 tests
   in `src/lib/tax/documents`.

## Dead or quarantined AI code

Evidence = importer script output (prod = non-test importers outside the module).

| Module | LoC | Evidence |
|---|---:|---|
| `src/lib/trading/ai/*` (model-registry, provider-fallback, degradation-manager) | 1,062 | prod=0, tests=3 |
| `src/lib/trading/engines/llm-trading-engine.ts` | 1,069 | only `src/lib/trading/index.ts:70-79` re-export; no consumer of `LLMTradingEngine`/`llmTradingEngine` |
| `src/lib/ai/proactive-alert-engine.ts` | 1,113 | prod=0, tests=0 |
| `src/lib/ai/weekly-summary-service.ts` | 905 | prod=0, tests=0 |
| `src/lib/ai/social-proof-nudges-service.ts` | 489 | prod=0, tests=0 |
| `src/lib/credit/services/DisputeLetterGenerator.ts` | 407 | prod=0, tests=0 |
| `src/lib/financial/transaction-categorizer.ts` | n/m | prod=0, tests=2 |
| `AIMLService.generateImage` + `TaskType.IMAGE_GENERATION` | — | no caller; also conflicts with the Nano Banana rule |
| Routes with no UI caller: `/api/ai/consensus`, `/api/ai/chat/message`, `/api/ai/chat/sessions*` | — | grep of `src/app src/components src/hooks mobile-app/app mobile-app/src` |

Roughly 5,000 LoC of AI-named code has no production importer. Recommendation for the runtime
migration: do not port these; delete or quarantine them in a separate, owner-approved change.

## Versions relevant to the program (from BRIEF.md, `package.json`)

`openai` 6.0.0 (dependency, `package.json:88`), `@anthropic-ai/sdk` ^0.71.2 (`:62`),
`@google/genai` ^1.50.1 (devDependency, `:102`), `zod` 4.6.5 (`:138`), `plaid` ^41.3.0.
Not installed: `@openai/agents`, `@anthropic-ai/claude-agent-sdk`, `@google/adk`. No tracing
library (Langfuse, LangSmith, OpenTelemetry) and no LangChain import found in `src` or `package.json`.
