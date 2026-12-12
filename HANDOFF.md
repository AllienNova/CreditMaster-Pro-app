# HANDOFF — Program 2026-12-11 (dogfood everything, agent runtime, Plaid, trading + credit-repair refresh)

**Goal:** dogfood every web page, API handler and mobile screen against a real backend; one AgentRuntime
port (OpenAI Agents SDK, Anthropic SDK, Google ADK); Plaid sandbox end to end; trading and credit-repair
correctness. Plan: `docs/specs/program-20261211/` (remediation-plan.md, delivery-plan.md).

**State (2026-12-12):** M1 long-run ended with STOP-CONDITION-MET on branch `program/m1` (worktree
`../Fynvita-m1`, base 1be543e). DONE: R-SEC-01 7e4980e, R-AG-00 c0db066, R-PLD-02a 5288dcd, R-TRD-06 5c6c899,
R-TRD-02 4da798c (+IDOR fix e4a0dd6), R-TRD-01 770e3ae (+121148a Codex fix), R-SEC-02 220578f,
R-CR-01 d429f1f (+252c860 erasure cascade), R-CR-03 d334003.
BLOCKED on the turn cap (1146): R-DEP-01, R-OBS-01 (also Sentry DSN + staging), R-SEC-03, R-CR-07.
Run log and queue: main tree `.claude/memory/runs/m1-20261212/` (RUNLOG.md, queue.md, check-stop.sh).

**Acceptance check:** `check-stop.sh` -> STOP-CONDITION-MET (type-check 0, lint 0, jest 19,511 pass / 0 fail).
Independent check: Codex review of 1be543e..program/m1, one P2 finding (halted row delete-and-recreate),
fixed in 121148a with pgTAP 12/12 and a negative control.

**Next step:** owner reviews `program/m1` and decides the merge; then a new long-run for the four
BLOCKED items. R-DEP-01 first: needs a worktree-local `npm ci` (worktree node_modules is a symlink to the
main tree, which other sessions use).

**Owner actions:**
1. Revoke the App Store Connect key (R-OWN-02); merging 7e4980e removes `mobile-app/credentials/` from
   any checkout that tracks it (files stay on disk here).
2. Counsel (R-OWN-04): pull instruction text in `src/lib/credit-bureau/pull-consent.ts`; whether
   credit_pull_consents must outlive erasure; D4.
3. Doppler `fynvita` keys (R-OWN-03), ZDR requests (R-OWN-05), Strativion package (R-OWN-06).

**New migrations (never applied to a shared or remote DB):** 20261212000000 trading halt,
20261212010000 credit_pull_consents + flag rows, 20261212010100 erasure cascade. Rollbacks in
`supabase/rollbacks/` (new convention). Gate F in `docs/deployment/LAUNCH_CHECKLIST.md` lists what must
happen before `credit_bureau_pull` turns on.

**Findings for R-SEC-03:** orders route reads accountEquity/dayTradesInWindow from the client body;
`broker_connections` absent from migrations; `useOrderExecution` takes broker keys in the browser;
trading_accounts FOR ALL policy lets a client set operating_mode=autonomous.

**Not run:** build, browser/device render of the screens R-CR-03 changed, staging soak of R-SEC-02.
