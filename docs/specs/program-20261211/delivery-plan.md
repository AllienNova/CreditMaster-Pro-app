# Delivery plan — Program 2026-12-11

Tasks: remediation-plan.md. Requirements: product-spec.md. Decisions: ADR-0024..ADR-0030.

## 1. Milestones

Totals are sums of task sizes in remediation-plan.md (S = 0.5 d, M = 1-2 d, L = 3-5 d). All hypothesis.

| Milestone | Composition | Engineering days | Exit check (scriptable) |
|---|---|---|---|
| M0 Unblock | 6 owner tasks + R-D1-01 (finish 9c/9d) | owner-paced, deadlines 2026-12-15..12-31; R-D1-01 0.5-1 | `npm run type-check` exit 0 on program base; `doppler secrets --only-names` lists 6 names; owner confirms key revoked |
| M1 Stop the bleeding | 7 S + 6 M + R-CR-07 (L) | 12-20 | All M1 tests pass; `npm audit --omit=dev --audit-level=high` exit 0; safety flags default off in migrations (grep test); staging alert fired once per alert type |
| M2 Baseline dogfood | 6 S + 3 M + 8 L-units (Android parity) + 10-day timebox | 40-59 | `docs/specs/evidence/dogfood-20261211/summary.json`: 203 web (× roles) + 233 iOS + 233 Android-render + 7 journeys + 283 cross-user probes, each PASS or finding id; visual verdict per web route |
| M3 Agent runtime + Repair Agents | 3 S + 10 M + 6 L | 29.5-51.5 | Zero model SDK/AIML imports outside adapters (grep); eval report per family; each family at 100% in **production** for 7 days within thresholds (R-AG-10) |
| M4 Domain refresh + live broker paths | 10 M + 5 L-units (R-CR-02 after D4) | 24-43 | All M4 tests pass; P1 list empty or owner-accepted in §7 |
| M5 Final dogfood | re-run, both mobile platforms | 14-23 | Same summary as M2 on post-M4 tree; zero open P0/P1 findings |
| **Total** | | **120-197** | |

Wall-clock can be shorter than the day total only where dogfood batches run as parallel subagents; human
triage of findings does not parallelize, so plan on the day total.

## 2. Sequencing rules

1. Nothing starts until R-OWN-01 (D1) clears the red tree.
2. M1 lands before M2, so dogfood never exercises live orders, bureau transmission or SSN uploads.
3. R-PLD-00 (plaid 52) runs before any other Plaid change, except R-PLD-02a, which is version-independent.
4. M2 runs before M3, so agent-migration regressions are measured against a known baseline.
5. One build/test agent at a time on the main worktree; dogfood runs in its own pinned worktree.
6. Each slice ends with a commit and a rewritten `HANDOFF.md` (global rule).
7. Every production deploy in R-AG-10 needs owner approval in conversation (global hard limit).

## 3. Execution shape

- M1, M3, M4: solo lead with one fresh subagent per independent task; one independent non-Claude review
  per CRITICAL feature on its final diff (global CLAUDE.md, `critical-review` skill).
- M2/M5: subagents per batch (7 web batches, iOS, Android, journeys, cross-user probes), each writing its own
  findings file; a fresh-context visual-verifier for the visual verdicts.
- A multi-hour unattended run requires the `long-run` skill and owner approval in conversation first.

## 4. Critical path

`R-D1-01 → R-OWN-03 → R-OWN-06 → R-DEP-01 / R-OBS-01 → R-PLD-00 → R-DOG-01 → R-DOG-03/04/05/09 → R-DOG-07 → R-AG-01 → R-AG-02 → R-AG-04 → R-AG-07a..e → R-AG-10 → R-TRD-04/05 → R-DOG-08`.
Legal branch: `R-OWN-04 → D3/D4 → R-CR-02`; `R-CR-07 → counsel sign-off → Repair Protocol go-live` (parallel; blocks protocol go-live and switching on live trading only).

## 5. Risks

| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|
| Counsel finds CRO or BD/RIA status | Medium-high (per review) | Product model change | Containment ships in M1 (R-TRD-02, R-CR-01, R-CR-05); R-CR-02 after D4 | Owner |
| `@google/adk` unfit for serverless | Medium (unverified) | One adapter needs a container host | R-AG-01 spike; Cloud Run fallback costed; ADR-0024 revisit | Eng |
| Plaid 52 / SDK changelogs partly unread (ADR-0029, ADR-0030 medium confidence) | Medium | Hidden breaking changes | One dependency per commit; focused tests per importer; sandbox journey | Eng |
| OpenAI/Gemini model ids wrong | Medium | Calls 404 | R-AG-02 confirms via `models.list()` | Eng |
| Mobile Release simulator build blocked by signing (historic) | Medium | Dev-build-only evidence | Try `expo run:ios --configuration Release` early in R-DOG-04; else record dev-build limitation per screen | Eng |
| Other sessions edit files mid-run | High (290 changed paths today) | Runtime stops itself; conflicts | Pinned worktree; board notes | Eng |
| Dogfood finds far more defects than the timebox | High | M2 grows | R-DOG-07 timebox with day-5 owner checkpoint | Owner |
| Vendor sandbox gaps (bureaus, DriveWealth) | Medium | Untested integrations | Mark UNMEASURED, not PASS | Eng |
| Agent eval token cost | Medium | Spend | D6 caps | Owner |
| Canary regression in production | Medium | User-facing errors | R-AG-10 auto-revert thresholds; per-agent flag | Eng |

## 6. SLOs (set in R-OBS-01; numbers are proposals for owner approval, D10)

| Surface | SLO |
|---|---|
| Order API (paper) | 99.5% non-5xx monthly; p95 < 800 ms |
| Kill switch | halt observed by all schedulers within one poll interval; 100% of fires alerted |
| Plaid sync | 99% of webhooks processed within 5 min |
| Chat (agent) | 99% non-5xx; p95 first token < 3 s |
| Letter generation | 99% complete within 90 s |
| Report Audit | 95% of uploaded reports audited within 3 min |
| Admission Sequence | p95 < 300 ms per order; 100% of orders carry the admitting package version |

## 7. Open decisions (each with a proposed default and deadline)

| ID | Question | Proposed default | Deadline |
|---|---|---|---|
| D1 | Other session's red credit-repair WIP: finish+commit or park on a branch? | **Resolved 2026-12-12: finish 9c/9d to its spec first (R-D1-01).** | 2026-12-15 |
| D2 | Force-push to purge `asc_api_key.p8` from history? | **Resolved: revoke + untrack, no history purge.** | 2026-12-15 |
| D3 | Trading posture after counsel: Alpaca Connect (user's own account, NC-06), Broker API, or registration | **Resolved: Paper + Linked (Alpaca Connect, any broker) + Fynvita Brokerage Accounts (Alpaca Broker API), all built now behind the flag; all Modes may go live through the Admission Sequence (ADR-0034).** Flag on only after counsel + partner approval. | 2027-01-31 (counsel engaged by 2026-12-22) |
| D4 | CROA posture: (A) self-help without dispute quotas or (B) compliant CRO | (A) self-help, NC-01/NC-02 pricing | 2027-01-31 (counsel engaged by 2026-12-22) |
| D5 | Which new capabilities (NC-01..NC-08) enter M5 | **Resolved: NC-08 in (R-PLD-06); NC-02, NC-05 out.** | 2027-01-15 |
| D6 | Model spend caps per user-month by tier and per eval run | **Resolved: as proposed.** | 2026-12-31 |
| D7 | API handler coverage target for FR-003 | **Resolved: ≥ 90% exercised; each other handler has a reason from {flag-off, webhook-only, cron, admin-only-destructive, dead}.** | 2026-12-20 |
| D8 | Android depth for mobile dogfood | **Resolved: full parity, Android ships at launch.** | 2026-12-20 |
| D9 | Beta with paid AI dispute letters before D4? | **Resolved: (b) sell AI letters in beta; risk accepted (§8).** | 2026-12-18 |
| D10 | SLO numbers in §6 | **Resolved: as proposed plus Report Audit (95% within 3 min) and Admission Sequence (p95 < 300 ms; version on 100% of orders).** | 2026-12-31 |

## 8. Accepted conditions

Critic cycle 2 (docs/specs/critic-review.md "Cycle 2") returned APPROVE WITH CONDITIONS. Disposition:

| Condition | Disposition |
|---|---|
| 1. Fix N-001 before R-AG-08 starts | Fixed 2026-12-11: one SSN-image rule in FR-007, architecture.md §5, agent-runtime.md §3; testable R-AG-08 acceptance |
| 2. Correct totals | Fixed: M2 37-54, total 87-141 |
| 3. Widen R-TRD-02 block-proof to the autonomous path | Fixed: R-TRD-02 covers orders route, autonomous executor, PCTT path and fly.toml secrets |
| 4. Cross-model review before finalizing | Accepted with rationale: global CLAUDE.md runs the non-Claude review once per CRITICAL change on its final diff; this is a plan, so the review is scheduled per CRITICAL feature (§3) rather than spent on the document. Owner may request one on the plan; not run in this session |
| Redocly lint of contracts | Not run (permission denied to the subagent); deferred to R-PLD-00 start as a precondition |
| Derived contracts reviewed by owner | Open: owner review requested alongside D1-D10 |
| D9 (b): AI dispute letters sold in beta before counsel's D4 answer | **Owner accepted the risk in writing, 2026-12-12:** possible CROA 15 USC 1679b(b) and Cal. Civ. Code 1789.13 advance-fee exposure (regulatory-review.md CR-02, P0) until D4 is answered. Revisit at counsel's opinion. |
| Live trading built before counsel and partner approvals (ADR-0034) | Owner accepted rework risk; flag stays off until approvals. |

## Revision History

- 2026-12-11: created.
- 2026-12-11: revised after critic cycle 1: totals re-summed from task sizes (F-004), critical path redrawn (F-003), production rollout in M3 exit (F-007), SLOs (F-009), risks for ADR-0029/0030 confidence, mobile Release build, ADK hosting, canary; D8-D10 added; R-OWN-04 deadline.
- 2026-12-11: critic cycle 2 conditions recorded in §8; totals corrected.
- 2026-12-12: grilling session: D1-D10 resolved (D4 open with counsel), D9 risk accepted, totals 120-197 days from task sizes, critical path adds R-D1-01 and R-OWN-06.
