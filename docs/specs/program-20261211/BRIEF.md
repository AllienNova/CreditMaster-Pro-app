# Program brief — 2026-12-11 (hybrid team-planning run)

Goal (owner's words, condensed): dogfood every screen from onboarding and every route (web + mobile),
build and visually inspect each one and make the app work; move the agent runtime onto OpenAI Agents
SDK, the Claude SDK and Google ADK; upgrade the trading engine and credit-repair protocols; apply
security updates; use the Plaid API.

## Owner decisions (2026-12-11, this conversation)
1. Agent runtime: one vendor-neutral AgentRuntime port, with adapters for OpenAI Agents SDK
   (`@openai/agents`), Claude (`@anthropic-ai/sdk` tool runner and/or `@anthropic-ai/claude-agent-sdk`)
   and Google ADK (`@google/adk`), and ALL THREE in production with a per-agent framework assignment.
2. Model keys: direct vendor keys (OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY) via Doppler;
   AIML gateway kept as fallback. Doppler is not yet configured for this repo.
3. Plaid: sandbox environment.
4. Trading + credit repair scope: correctness + dogfood, regulatory refresh, broker/API upgrades,
   new capabilities (unnamed by owner: propose candidates, mark `(hypothesis)`).

## Facts at start (observed 2026-12-11)
- Installed: openai 6.0.0 (npm latest 7.73.0), @anthropic-ai/sdk ^0.71.2 (latest 1.20.0),
  @google/genai ^1.50.1 (latest 3.9.0), plaid ^41.3.0 (latest 52.2.0).
- Not installed: @openai/agents (latest 0.23.2), @anthropic-ai/claude-agent-sdk (0.3.346), @google/adk (2.6.0).
- LLM importers: src/lib/model-router.ts, src/lib/aiml-service.ts, src/lib/ai/providers/*,
  src/lib/tax/documents/providers/openai-vision-provider.ts, src/lib/monitoring/service-probes.ts.
- Custom agents: src/lib/trading/agents/* (BaseAgent + 7), src/lib/ai/*, src/lib/credit-repair/*,
  src/lib/student-loan-agent/*, src/lib/ai-orchestrator.ts.
- Prior verification program: docs/specs/verification-program.md, docs/specs/dogfood-report.md,
  docs/specs/dogfood-findings-20260915.md, scripts/dogfood-sweep.mjs, scripts/dogfood-sweep-sharded.sh,
  scripts/mobile-render-sweep.mjs, .claude/last-verification.json (last PASS: 18,913 web tests).
- Working tree has another session's uncommitted + staged changes (payments, credits, mobile dispute
  screens). DO NOT modify, stage, stash or revert them. Read-only except your own output file.

## Rules for every subagent
- Write ONLY your assigned output file(s) under docs/specs/program-20261211/. No source edits.
- Every claim carries `file:line`, a command + its output, or a URL to vendor docs. No invented APIs,
  flags, versions or regulations. Unverified = say "unverified".
- Severity: P0 blocking (security, data loss, money, legal), P1 high, P2 medium, P3 low.
- No secrets in output. Never print env values; names only.
- Plain prose, no em dashes, no filler. Return to the lead a summary of 200 words or fewer.
- Read project memory notes in ~/.claude/projects/-Users-kimalhonourdjam-Documents-Projects-Github-Projects-Fynvita/memory/ when relevant.
