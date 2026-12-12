# ADR-0025 — Direct vendor model keys come from Doppler; AIML stays as fallback with per-provider model ids

- **Status:** Proposed (owner chose direct keys via Doppler on 2026-12-11)
- **Date:** 2026-12-11
- **Deciders:** owner (keys, spend); engineering (routing)
- **Confidence:** medium (routing design high; OpenAI and Gemini model ids unverified until R-AG-02)
- **Related:** ADR-0024

## Context

1. `.env.local` holds `AIML_*`, `GEMINI_API_KEY` and `PLAID_*` names; there is no `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`, and `doppler secrets` fails in this repo (no project configured, observed 2026-12-11).
2. `src/lib/ai/providers/google-provider.ts` reads `GOOGLE_API_KEY`, not `GEMINI_API_KEY` (current-architecture.md, finding on env mismatch). `@google/genai` is a devDependency.
3. The registry passes AIML-style ids such as `anthropic/claude-4.5-sonnet` unchanged to vendor SDKs; a 400/404 is classified non-retryable, so turning on a direct key breaks the call instead of falling back (current-architecture.md F1).
4. Global rule: secrets live in Doppler and run through `doppler run -- <cmd>`.

## Decision

We will read `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` and `GEMINI_API_KEY` from a Doppler project `fynvita` (configs `dev`, `stg`, `prd`), map a canonical model id to a per-provider id in one table, and fall back to AIML only on retryable errors or a missing key.

## Rationale

- Direct keys are required for native tool calling, prompt caching and ADK sessions, which the AIML gateway proxies only partially (research-notes.md §2, §3).
- One id table removes F1 and makes model upgrades one-line changes.

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| AIML gateway only | One key, one bill | Loses native features the frameworks rely on | Owner decision |
| Keys in `.env.local` / Vercel env | No new tool | Violates the Doppler rule; drift across envs | Global rule |

## Consequences

### Positive
- One place to rotate model keys; Vercel pulls from the Doppler integration.

### Negative
- Owner must create the Doppler project and add three keys (external action, R-OWN-03).

### Neutral / follow-ups
- `@google/genai` moves to `dependencies`; `GOOGLE_API_KEY` reads become `GEMINI_API_KEY` with the old name accepted for one release and logged as deprecated. Google ADK reads `GOOGLE_GENAI_API_KEY` (research-notes.md §3, README); the ADK adapter passes the key explicitly from `GEMINI_API_KEY` rather than relying on ADK's env lookup, so one Doppler secret serves both.
- Model ids: Anthropic defaults `claude-sonnet-5-5` (agents), `claude-opus-5-5` (letters review), `claude-haiku-5-5` (classification). OpenAI and Gemini ids are confirmed with `models.list()` at R-AG-02 before they enter the table (research-notes.md §5 rates them low-medium confidence).

## Implementation notes

- `src/lib/ai/providers/model-ids.ts`: `canonical → {openai, anthropic, google, aiml}`.
- `scripts/check-env.*` gains the three names; `npm run check-env` fails when a key for an enabled adapter is absent.
- Zero-data-retention: request ZDR for Anthropic and OpenAI org accounts; do not use Batch, Files or OpenAI Conversations for user data (research-notes.md §6).

- Key rotation: model keys rotated every 90 days and on any suspected exposure; `BANK_TOKEN_ENCRYPTION_KEY` rotation runbook (re-encrypt in place) written in R-OBS-01's runbook set.
- ZDR: owner submits ZDR requests to OpenAI and Anthropic by 2026-12-31 (R-OWN-05); until confirmed, no SSN-bearing input goes to any vendor (FR-007).

## Revisit triggers

- AIML adds native tool-call passthrough for all three vendors at lower cost.
- A vendor changes its retention terms for API data.

## References

- research-notes.md §2, §5, §6; current-architecture.md F1; `~/.claude/CLAUDE.md` secrets rule.
