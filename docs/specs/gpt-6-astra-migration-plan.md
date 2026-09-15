# Fynvita migration plan: GPT-6 Astra

Date: 2026-09-13  
Status: Runtime prerequisite implemented and verified; Astra adapter, routing, evaluations, and activation remain planned.  
Scope: Fynvita's application AI services. Changing the model used by the Codex development task is separate.

## 1. Recommendation

Introduce **GPT-6 Astra (`gpt-6-astra`) through a dedicated OpenAI Responses adapter behind the existing `ModelRouter`**. Start with selected text analysis and document drafting workflows. Keep inexpensive chat, other providers, image generation, speech, transcription, and embeddings on their existing routes until separate evidence justifies changing them.

This preserves Fynvita's provider abstraction while addressing the actual migration work: incompatible request options, incomplete response contracts, calls that bypass routing, and missing controls for reasoning cost. An environment-variable change alone is insufficient.

Use the existing Node.js application, provider registry, Supabase feature flags, and testing tools. Keep the current AI framework and hosting. Limit database changes to the feature flags and persistent spend controls needed for this migration.

The outcome is complete when each selected workflow meets its quality, privacy, latency, and cost gates; routing and rollback are tested; and remaining legacy routes are explicitly documented. Enabling Astra does not establish public launch readiness.

## 2. Evidence from the current checkout

Inspected branch: `codex/verification-local-foundation`. The checkout contains extensive pre-existing uncommitted work, which the runtime upgrade preserved. Source findings below describe the Astra migration baseline; the separately completed runtime checks are recorded in the [Node 24 verification report](../reports/NODE_24_UPGRADE_VERIFICATION_2026-09-13.md).

| Area | Observed behavior | Migration consequence |
| --- | --- | --- |
| [OpenAI factory](../../src/lib/ai/providers/openai-provider.ts) and [shared adapter](../../src/lib/ai/providers/openai-compatible-provider.ts) | OpenAI uses Chat Completions, with sampling options and `max_tokens`. Streaming exposes text deltas but lacks the full status, tool, and usage contract. | Give OpenAI a Responses implementation. Keep the shared adapter for providers that still need it. |
| [Provider contracts](../../src/lib/ai/providers/types.ts) and [AIML contracts](../../src/lib/aiml-service.ts) | Messages are string-based; options omit reasoning effort, structured output, and cancellation. Completion usage has only three basic token counts. | Extend neutral contracts deliberately, with an adapter for existing text consumers. |
| [Model router](../../src/lib/model-router.ts) | Routes name models explicitly; Astra is absent. Unknown model metadata can pass selection, and unsuccessful filtering can return the primary model. There is no router streaming method. | Register Astra explicitly, enforce capability and budget constraints, and route streaming through the same policy. |
| [AI orchestrator](../../src/lib/ai-orchestrator.ts) | Constructs AIML eagerly, selects models through the router but makes several direct AIML calls, parses JSON manually, and hardcodes the consensus meta-model. | Remove the mandatory AIML dependency for OpenAI-only workflows and route generation through one controlled entry point. |
| [Investment signals](../../src/lib/investments/signal-generator.ts), [trading engine](../../src/lib/trading/engines/llm-trading-engine.ts), and [tax vision provider](../../src/lib/tax/documents/providers/openai-vision-provider.ts) | Contain additional direct model calls. OCR has its own OpenAI client and GPT-4o selection. | Inventory these as separate migrations; do not change trading actions or OCR through a global model replacement. |
| [Chat engine](../../src/lib/ai/chat-engine.ts) and [financial chat](../../src/lib/ai/financial-chat-engine.ts) | Supply sampling options; reported model metadata can reflect selection rather than the provider that actually answered. | Translate options by capability and report actual provider/model after fallback. |
| [Direct AIML lint rule](../../eslint-rules/no-direct-aiml-service.js) | Allows several exceptions and does not guard direct OpenAI imports. | Shrink exceptions as callers migrate; add a narrow provider-boundary rule. |
| [Package manifest](../../package.json) and [lockfile](../../package-lock.json) | OpenAI is pinned to `6.0.0`, compatible with the project's Zod 4 dependency. Its reasoning types include `minimal`, `low`, `medium`, and `high`, but omit Astra's `xhigh` and `max`. | Select and pin an SDK version that types every Astra option used before activating the adapter. Avoid unsafe casts to conceal incompatibility. |

The runtime prerequisite is complete: Node 24.21.0 is installed and pinned in `.nvmrc`, web and mobile declare Node `24.x`, and CI, Docker, and EAS configuration use Node 24. Clean web and mobile installs succeeded. OpenAI SDK 6.0.0 resolves the former SDK 4/Zod 4 peer conflict, and obsolete `openai/shims/node` imports were removed. Web type checks, all executed web tests, the production build, and local and Docker liveness checks passed. This establishes compatibility for the current application paths; full Astra SDK typing, account access, Responses behavior, and evaluations remain unverified. Run `nvm use` in the project: the machine-wide default Node selection was preserved.

## 3. Official API constraints

The requested model is documented, but this project's API entitlement, rate limits, and successful access were not tested. Model availability in Codex does not establish application API access.

| Constraint | Required handling |
| --- | --- |
| API model ID is `gpt-6-astra`; reasoning levels are `low`, `medium`, `high`, `xhigh`, and `max`. | Use the exact ID. Start at low or medium; evaluate higher effort per workflow. |
| Astra tool calling requires Responses, although text Chat Completions is supported. | Standardize the new OpenAI implementation on Responses. |
| Sampling options including `temperature`, `top_p`, and `top_logprobs` are unsupported; Chat `logprobs` is also unsupported. | Build an allowlisted Astra request instead of forwarding shared options. |
| Responses uses `reasoning.effort`; Chat uses `reasoning_effort`. | Translate the neutral option inside the provider adapter. |
| EU residency supports Standard, not Fast priority. | Validate the selected project, region, endpoint, and service tier before activation. |

Source: [OpenAI's GPT-6 Astra migration guide](https://developers.openai.com/api/docs/guides/latest-model?model=gpt-6-astra). Recheck the guide at implementation time.

The model accepts text and images and produces text; it does not replace audio or video models. Its documented context window is 1,050,000 tokens with up to 128,000 output tokens. Those limits are capabilities, not recommended application budgets. No dated Astra snapshot was verified during this review. Record the model ID actually returned and use recurring evaluations to detect alias changes. [Model reference](https://developers.openai.com/api/docs/models/gpt-6-astra)

Responses returns typed output items rather than `choices`. Use text extraction for simple completions and retain tool calls, matching call IDs, and necessary reasoning context for multi-turn tools. Structured output configuration moves to `text.format`. Streaming needs event-aware translation and terminal status handling. [Responses migration guide](https://developers.openai.com/api/docs/guides/migrate-to-responses)

## 4. Target architecture and contracts

```mermaid
flowchart TD
  A[Authenticated API route] --> B[Workflow orchestrator]
  B --> C[ModelRouter: workflow policy and budget]
  C --> D[OpenAI Responses adapter]
  C --> E[Existing provider adapters]
  D --> F[Normalized result and actual usage]
  E --> F
  F --> G[Schema and business validation]
  G --> H[Existing application response]
  I[Server feature flags and cohort policy] --> C
```

**Workflow layer:** owns the task, authorized data retrieval, prompt/schema version, deterministic calculations, and permitted tools. It must not choose raw transport options or call a vendor SDK. User identity comes from existing authentication, never model output.

**Router:** owns model capability checks, workflow-specific effort and token limits, permitted providers, fallback order, and remaining deadline/budget. Reject an impossible policy instead of returning an incompatible primary model. Keep model catalogue names separate from API IDs so `openai/gpt-6-astra` is translated to `gpt-6-astra` exactly once.

**OpenAI adapter:** owns Responses request translation, supported parameters, API errors, cancellation, streaming events, and usage extraction. Validate any configured base URL against the intended endpoint policy. Never send an Astra model ID to AIML unless that provider's support and contract have been separately verified.

**Neutral request contract:** typed text/image message parts as needed; task and prompt version; optional output schema or tool definitions; reasoning effort; output budget; deadline/abort signal; explicit state-storage policy. Keep vendor-only transport fields inside the adapter. Existing text-only callers can continue through a compatibility bridge while they migrate.

**Neutral result contract:** actual provider/model, provider request ID, completed/refused/incomplete/cancelled/failed status, typed output, finish details, and usage. Represent missing usage as unknown rather than zero. Preserve provider detail for cached input and reasoning tokens without double-counting output tokens. Cost must distinguish an estimate from final accounted usage.

**Streaming contract:** text/tool deltas and exactly one terminal outcome, followed by usage when available. Test aborts and errors during iteration, not just stream creation. Once visible output has been delivered, do not silently restart generation with a fallback provider.

**Failures:** distinguish invalid input/schema, authentication, refusal, context overflow, rate limits, transport faults, and incomplete output. Use bounded retries only for retryable failures within one shared deadline and spend allowance; honor server retry guidance. Retrying an external tool action requires its own idempotency contract. Missing credentials must never appear as successful Astra execution.

## 5. Workflow migration policy

| Workflow | Initial policy | Evidence required before expansion |
| --- | --- | --- |
| Credit-report explanation, document analysis, dispute drafting | First Astra candidates; low/medium effort by default, high only after measured benefit. | Source fidelity, no invented account details, useful output, and schema/business validation. |
| Financial coach and longer reasoning | Evaluate after the first candidates. Keep quick chat on its inexpensive route. | Actual answer quality and latency justify incremental cost. |
| Consensus | Preserve independent provider/model diversity. Make the meta-model configurable through the router. | Explicit quorum, partial-failure behavior, full participant/meta-model provenance. Do not treat word overlap as calibrated confidence. |
| Investment signals and trading analysis | Offline evaluation first; later, isolated analysis-only shadow traffic. | No change to deterministic risk controls, order execution, payment actions, or user authorization. |
| Tax OCR/vision | Separate later work item with extraction schemas and image privacy review. | Realistic document fixtures, exact critical-field extraction, and failure-state tests. |
| Images, speech, transcription, embeddings, moderation | Retain current routes. | A separately scoped reason and test plan for any replacement. |

For structured financial outputs, use strict supported schemas and runtime business validation. Handle refusals and incomplete results before parsing. Required fields must not pressure the model to invent facts: represent missing evidence explicitly, for example with nullable values and an insufficient-data status. Generate schemas and types from one maintained definition where practical. [Structured outputs guide](https://developers.openai.com/api/docs/guides/structured-outputs)

Monetary arithmetic, tax calculations, loan schedules, eligibility rules, and trading limits remain deterministic application logic. Astra can explain a validated result; it must not replace authoritative calculations. Add tools only when a workflow needs them, beginning with authorized reads. This plan does not authorize new autonomous financial actions.

## 6. Privacy, state, and cost controls

Use stateless requests with `store: false` initially. This disables Responses application-state storage but does **not** itself establish Zero Data Retention: default abuse monitoring may retain content for up to 30 days, subject to exceptions. ZDR/MAM require account approval and configuration. Image handling has additional retention exceptions. Verify project settings before sending production financial documents; avoid background mode and new hosted tools in the first release. [API data controls](https://developers.openai.com/api/docs/guides/your-data)

Minimize names, account identifiers, addresses, and full-report content before requests. Avoid raw prompts and documents in logs; log workflow/prompt version, actual provider/model, status, latency, usage, and redacted error categories. Apply the same privacy policy to fallback providers. Shadow execution doubles the relevant data processing and must use approved data and providers.

Documented Standard pricing is $10 per million input tokens, $1 per million cached input tokens, $12.50 per million cache-write tokens, and $50 per million output tokens. Above 272,000 input tokens, long-context multipliers apply to the entire request: 2× input/cache and 1.5× output. [Astra pricing and limits](https://developers.openai.com/api/docs/models/gpt-6-astra)

An illustrative request with 2,000 uncached input tokens and 500 billed output tokens, including reasoning, costs **$0.045**; 100,000 such requests cost **$4,500**. This excludes tools, cache writes, retries, and consensus calls. It is a sizing example, not Fynvita's measured bill.

Set per-workflow input/output ceilings, effort policy, request deadline, per-user allowance, and a daily Astra spend cap. Reserve estimated spend atomically before dispatch using an existing reliable budget store if available; otherwise design the minimal persistent ledger during implementation. Reconcile actual usage afterward and retain a conservative reservation when usage is unavailable. A process-local counter is insufficient across application instances. Cost-tier labels alone cannot enforce these limits.

## 7. Ordered implementation work

The IDs below are proposed local planning identifiers. Reconcile them with the canonical implementation plan before scheduling; the current documents disagree about some wave status and references.

| ID | Work and primary responsibility | Depends on | Exit evidence |
| --- | --- | --- | --- |
| ASTRA-01 | Architect: capture source/dependency baseline; inventory every model call and classify migrate/retain; reconcile SSOT task placement. | — | Reviewed call-site map, owned workflow list, explicit exclusions, baseline test results. |
| ASTRA-02 | Backend: verify project access, endpoint, limits, retention/residency configuration, SDK/runtime/peer compatibility, and a synthetic minimal Responses request. | 01 | Successful project-scoped response and recorded limits/settings; compatible SDK and runtime versions pinned, with clean installation evidence. Access failure blocks activation, not offline development. |
| ASTRA-03 | Backend: define neutral request/result/stream contracts and model capabilities; implement dedicated OpenAI Responses adapter. | 01; live checks need 02 | Contract tests for parameters, statuses, usage, cancellation, and errors; legacy providers retain existing behavior. |
| ASTRA-04 | Backend: add Astra metadata and workflow policies; enforce capabilities, budgets, deadlines, fallback rules, and actual-model reporting. | 03 | Routing tests prove incompatible or over-budget requests cannot reach Astra; failure tests prove no unverified AIML substitution. |
| ASTRA-05 | Backend: decouple eager AIML construction; migrate selected orchestrator/chat paths; introduce output schemas and prompt versions. | 04 | Selected workflows run through the router; OpenAI-only paths do not require an AIML key; all schema/status branches exercised. |
| ASTRA-06 | Backend: migrate consensus and additional approved text callers; tighten direct-SDK lint boundaries. Keep OCR and trading activation separate. | 05 | Call-site inventory reconciled; diversity/quorum/provenance tests pass; retained modality exceptions documented. |
| ASTRA-07 | QA/domain owners: run baseline-versus-Astra evaluations and adversarial cases; set acceptance thresholds from measurements. | 02, 05 | Reproducible scored report per workflow, with latency and complete cost accounting. |
| ASTRA-08 | Backend/operations: implement default-off flags, stable cohorts, redacted telemetry, spend controls, and rollback drill. | 04; drill needs 05 | Flag outages, budget races, provider faults, stream interruption, and disabling Astra tested. |
| ASTRA-09 | Release owner: approved shadow run, then staged activation per workflow. | 06, 07, 08; applicable launch gates | Each stage meets recorded gates; rollback works under load; product/security owners approve activation scope. |
| ASTRA-10 | Architect: remove superseded text paths and temporary bridges after the agreed observation period; update SSOT and runbook. | 09 | No unexplained direct calls; retained providers/modalities have explicit owners; final evidence and operating instructions recorded. |

Contract design and offline adapter tests can proceed while API access is unresolved. Do not advance live evaluations, shadow traffic, or activation on the assumption that access will become available.

## 8. Verification and acceptance

Build a versioned synthetic or de-identified evaluation set from the selected workflows. Record the exact baseline model/prompt, Astra effort/prompt, input, expected constraints, evaluator version, usage, and latency. Use paired comparisons. Human review is required for financial factuality and misleading claims; model judging alone is insufficient.

Minimum fixture coverage:

- Valid, empty, malformed, contradictory, incomplete, and oversized inputs; unsupported images where applicable.
- Refusal, schema failure, truncated output, provider timeout, 429/5xx, invalid credentials, disconnect, and cancellation.
- Prompt injection embedded in documents; attempts to obtain another user's information or invoke unauthorized tools.
- Exact monetary calculations checked against deterministic results; unsupported financial assertions and invented facts.
- Tool-call correlation and continuation where used; consensus quorum and provider diversity.
- Usage missing or arriving late; cached/reasoning token accounting; concurrent budget exhaustion; fallback spending.

Proposed gates, to ratify before rollout: zero critical privacy, authorization, action-safety, or fabricated-identity/account failures in the acceptance set; every structured result either passes validation or returns an explicit non-success status; no material quality regression on required rubric dimensions; and workflow-specific p95 latency and cost ceilings agreed from baseline measurements. Report sample size and uncertainty; passing a finite set does not prove universal safety.

Implementation must run the repository gates against the implementation branch: lint, TypeScript, Jest with relevant coverage, production build, dependency audit, and applicable security review. Extend existing provider, router, orchestrator, and financial-chat tests. Add real HTTP/browser verification for changed user paths. A mocked provider test cannot establish endpoint access, database/RLS behavior, or deployed operation. Unresolved pre-existing failures must be recorded explicitly and assessed against activation gates.

```bash
nvm use
npm run lint
npx tsc --noEmit
NODE_ENV=test npm test -- --runInBand
npm run build
npm audit
```

The runtime upgrade executed the full web checks above. Lint, types, 931 test suites (18,369 tests), and the production build passed; two suites and 20 tests were skipped. The dependency audit failed with 39 reported vulnerabilities. Mobile lint, types, all 141 test suites (1,695 tests), and production export passed, but the mobile test command failed its coverage thresholds and its dependency audit reported 54 vulnerabilities. These are existing-application checks, not Astra compatibility or live API evidence. Repeat the relevant gates after implementing the Astra adapter and see the [runtime verification report](../reports/NODE_24_UPGRADE_VERIFICATION_2026-09-13.md) for limits.

## 9. Rollout and rollback

Reuse the [server flag reader](../../src/lib/flags/index.ts) and [feature-flag migration pattern](../../supabase/migrations/20260516000000_feature_flags.sql). Add typed global/workflow Astra flags defaulting to false. Existing flags are booleans with a one-second process cache, not a percentage rollout system. Implement stable authenticated-user/workflow cohort selection in server policy, with an explicitly configured percentage.

The flag reader can throw on database failures. At the routing boundary, a flag read error must leave Astra disabled and select only an approved baseline route, or return unavailable. Do not interpret an error as permission to enable it.

Suggested sequence per workflow: approved analysis-only shadow traffic → 1% → 5% → 25% → 100% of the eligible cohort. Use minimum observation time and sample counts chosen from actual traffic; low volume does not justify automatic advancement. Shadow results must not execute tools with side effects, create disputes, modify records, or place trades. Include their cost in the budget.

Pause expansion for exceeded error, cost, latency, or quality thresholds. Disable immediately for confirmed privacy or authorization failures. Measure a proposed rollback target of no new Astra dispatches within 60 seconds of disabling the flag, accounting for caches and configuration propagation. Cancel in-flight work where supported; treat already streamed output explicitly. Verify the baseline route remains compatible with the same workflow contract before using it as rollback.

Keep application rollout controls separate from public launch approval. [SSOT](../ssot/SSOT.md) records conditional closed-beta status and outstanding launch conditions; [launch checklist](../deployment/LAUNCH_CHECKLIST.md) and [QA report](../qa/qa-report.md) govern the relevant deployment decision. Their current closure was not proven by this research.

## 10. Open decisions and completion record

Resolve during ASTRA-01/02: first eligible workflows and owners; account access and limits; approved data regions/retention; per-workflow quality, latency, and spend limits; permissible fallback providers; and canonical task placement. These decisions block activation where relevant, not preparation of this plan.

The installed Vercel CLI was upgraded from 59.11.7 to 59.16.0 and its version was verified. No deployment was performed. The project's Node `24.x` engine declaration selects that runtime for a subsequent Vercel deployment.

The Node 24 prerequisite and current-application SDK compatibility work are complete, with evidence in the [runtime verification report](../reports/NODE_24_UPGRADE_VERIFICATION_2026-09-13.md). The Astra migration itself remains planned: no Astra adapter, model routing change, rollout activation, paid model request, live model access check, or Astra evaluation was performed. Database/RLS behavior, remote EAS builds, and deployed operation were not verified. Mobile coverage and dependency audit failures remain open. Astra implementation completion requires the evidence listed above.
