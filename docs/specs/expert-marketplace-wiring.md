# Expert marketplace — wiring specification

**Status:** not started. Service layer and schema exist; the HTTP surface does not.
**Opened:** 2026-09-17
**Source:** `audit:idor` remediation + external review panel (MiniMax-M3), 2026-09-17.

---

## 1. What exists today

`src/lib/services/expert-sessions-service.ts` implements an adviser marketplace:
applications, verification, profiles, availability, session booking, the session
lifecycle, and reviews. `supabase/migrations/20260908000000_expert_directory.sql`
creates `experts`, and the session and review tables exist alongside it.

**Exactly one method is reachable over HTTP.** `GET /api/experts` (`withAuth`)
calls `getExperts()`, which restricts to `status = 'verified'` and selects public
columns only — no `email`, `phone`, `license_number`, or `user_id`.

Everything else — `submitApplication`, `getApplication`, `approveApplication`,
`getExpert`, `updateExpertProfile`, `setAvailability`, `bookSession`,
`getSession`, `getExpertSessions`, `getClientSessions`, `updateSessionStatus`,
`completeSession`, `submitReview`, `getExpertReviews` — has **zero callers
repo-wide**. Verified 2026-09-17 by grep across `src/`, `mobile-app/`, `cypress/`
and the Playwright specs.

So the feature is built and unwired. This document is what has to be true before
any of it is exposed.

## 2. Why this is a specification and not a bug list

Because the methods are unreachable, none of the defects below is exploitable
today. Each becomes live the moment a route calls the method. They are therefore
acceptance criteria for the wiring work, not a remediation backlog against
running code.

Two were fixed ahead of the rest, because a write that takes an arbitrary row id
on a service-role client is dangerous even unwired:

- `updateExpertProfile` is now scoped by `user_id` with a closed editable field
  set (`ExpertProfileEdit`). `status`, `verifiedAt`, `totalSessions`,
  `averageRating`, `reviewCount` and `responseRate` are not writable by the
  adviser they describe.
- `setAvailability` is scoped by `user_id` and no longer discards its error.

## 3. Acceptance criteria for wiring

Each item is a MUST for the route that exposes the named method.

### 3.1 Identity and authorization

- **AC-1** No route may pass a caller-supplied `userId`, `clientId` or
  `expertId` into a method as the identity of the actor. The actor is the
  authenticated user from `withAuth` / `withPermission`. A caller-supplied id
  may only ever name the *counterparty* or the *target row*, and must then be
  checked.
- **AC-2** `submitApplication` MUST ignore any caller-supplied `userId` and use
  the authenticated user. It MUST reject when an open application or an existing
  `experts` row already exists for that user.
- **AC-3** `approveApplication` MUST require an admin role, MUST only transition
  from `pending`/`under_review`, MUST check its update error, and MUST refuse if
  an `experts` row already exists for `application.user_id`. Today it can be
  called twice and mint two adviser rows for one person.
- **AC-4** `updateSessionStatus` and `completeSession` MUST verify the caller is
  the session's expert or client (or an admin), and MUST validate the status
  transition rather than accepting any target state.
- **AC-5** `submitReview` MUST verify the caller is the session's client, that
  the session is `completed`, and that no review exists for it. It MUST validate
  `rating` and every sub-rating into `[1,5]`.
- **AC-6** `bookSession` MUST require `expert.status = 'verified'`, MUST require
  `scheduledAt` to fall inside the adviser's `availableSlots`, and MUST read
  `expert_name` / `client_name` from the database. They are caller-supplied
  strings today and the directory renders them.

### 3.2 Data exposure

- **AC-7** No route may return the result of `getExpert` as-is. It selects `*`
  from a table holding `email`, `phone` and `license_number`. Either narrow the
  select to the `getExperts` column list, or add an owner/admin-scoped accessor
  and keep the wide read off the public path.
- **AC-8** `getSession`, `getExpertSessions` and `getClientSessions` select `*`
  from `expert_sessions`, which carries `meeting_url`, `expert_notes` and
  `client_notes`. `meeting_url` is a credential into the paid video room. These
  MUST be scoped to a participant and MUST NOT return the other party's notes.
- **AC-9** `getExpertReviews` returns `clientId`, which lets any caller build a
  reviewer-to-adviser graph. Project to public review columns.

### 3.3 Correctness

- **AC-10** `completeSession` increments `experts.total_sessions` with a
  read-modify-write (`expert.totalSessions + 1`). Two concurrent completions
  lose one. Replace with a database-side increment, following the atomic-RPC
  template in commit `d64e8d5`, inside the same transaction as the session
  update. It also discards both update errors.
- **AC-11** `submitReview` writes three tables (insert review, set `has_review`,
  recompute the average) with no transaction. A partial failure leaves
  `has_review` true with a stale rating. One RPC.
- **AC-12** `updateExpertRating` recomputes from `is_public = true` reviews only,
  so toggling a review's visibility leaves the displayed average inconsistent
  with the list. Recompute on every visibility change, not only on insert.
- **AC-13** `createExpert` stamps `status: "verified"` and `verifiedAt` on
  approval, conflating approval with credential verification — there is no step
  where a licence is checked against its issuing body. It also hardcodes
  `timezone: "America/New_York"`, `hourlyRate: 150`, `offersFreeConsult: true`
  and `freeConsultMinutes: 15`, and `timezone` is not in `ExpertProfileEdit`, so
  an adviser outside New York cannot correct it. Seed these from the application
  or make them editable.
- **AC-14** `getExperts` honours only `minRating`, `maxRate` and `specialties`
  from `ExpertDirectoryFilters`. Any other field on that type is accepted at the
  type level and silently ignored at runtime. Handle every key or reject
  unknown ones.

## 4. Open decision

`ExpertSessionsService` holds a module-level service-role client. The rest of
the codebase does the same (51 API routes on service-role, 0 on a
token-bound client), with `audit:idor` enforcing the explicit owner filter and
`audit:rls` enforcing RLS at the database. The panel recommends per-request
RLS-scoped clients instead.

That is a platform-wide decision, not one to take inside this feature. Whichever
way it goes, this service must follow the same convention as the other 51 — it
must not become the one exception. Raise it as an ADR before the wiring starts.

## 5. Verification

Wiring is done when, in addition to the standard gates:

- every route above has a negative-auth test (wrong user, no user, wrong role)
  registered in `test:auth-negative`;
- `audit:auth` counts the new routes;
- `audit:idor` stays at exit 0 with no new baseline entries;
- a dogfood pass books, completes and reviews a session end to end.
