# HANDOFF: app-wide design, honesty and security review (2026-12-28)

**Goal:** review and fix every existing screen, route and journey (web and mobile), the agent and trading
code, and reconcile M1. Program plan: `docs/specs/program-20261211/` (delivery-plan, remediation-plan).

**Branches** (sibling worktrees of the main checkout)
- `program/dec14-batch-20261227` (`Fynvita-gem`): the working branch, pushed, last code commit 0bca644.
- `program/m1` (`Fynvita-m1`) f808fd5: security milestone, pushed, not merged.
- `trial/m1-into-program-20261227` (`Fynvita-m1trial`) 511fea5, local: proof that M1 merges. Carries the
  migration `20261228000000_erasure_cascade_reunited.sql`; a plain merge without it leaves erased users' data.
- `program/integration-20261227` (`Fynvita-int`): 75 uncommitted entries (stock-analysis rebuild, mobile holdings).
- `feat/uiux-review` (`Fynvita`): about 240 uncommitted paths from other sessions. Do not touch.

**Last gates at 0bca644 (2026-12-28):** web types and lint 0; changed-line coverage pass (21,133 tests, 0 failed);
mobile types 0, 2,940 tests; repo audits pass except rls and cascade, not run; build 0. Ten admin pages rendered at
390/768/1280/1440, light and dark: 0 axe, overflow or load failures.
Never run: Cypress, any phone or simulator render, a real AI or market-data provider, staging.

**Waiting on the owner**
1. Paid plans never grant paid permissions: `resolveRoleFromDb` reads `profiles.role`, payment sets
   `subscription_tier`; 14 API routes refuse paying customers. Fix designed, not applied.
2. Merge M1 using the trial's resolution.
3. Web stock-analysis files in `Fynvita-int`; deletion of its four retired mobile analyze screens.
4. The four billing screens (page heading, scroll focus, button colour).
5. Mobile trading signal-detail, agents, history; the five mobile spending screens (approved, tool check still blocks).
6. Rotate the leaked Supabase service-role key and admin password; revoke the App Store Connect key (8e5481d).
7. Counsel (credit-repair fees, live trading), zero-retention terms with AI providers, Doppler keys, market data.

**Next, needs no approval**
- `/api/addons/subscribe` still sells `family_member`, which the app does not deliver: ask, then close.
- Admin metrics count new users, value and success from at most 1,000 rows; disputes PATCH allows statuses the DB refuses.
- Dashboard cards without a next step; paper/simulated label beside New Order on `/trading`.
- Mobile rendering on a simulator; end-to-end journeys; agent runtime review; R-SEC-03 remainder; R-DEP-01; R-OBS-01.

**Local test stack:** Supabase `fynvita-int` (API 55321, DB 55322), QA users `qa-*@example.test`.
