# Dependency upgrade plan — 2026-09-15

Scope: the "everything including majors" upgrade, both workspaces. Node 24.21.0 was
already done in a prior slice and is not revisited here.

Every version below was read from the npm registry on 2026-09-15, and every
blast-radius number was measured against this checkout, not estimated.

---

## 1. Measured state

### Web (`/`)

| Package | Installed | Latest | Gap |
|---|---|---|---|
| `next` | 15.5.15 | 16.3.5 | major |
| `react` / `react-dom` | 19.2.3 | 19.3.0 | minor |
| `typescript` | 5.9.3 | 7.0.2 | 2 majors |
| `eslint` | 9.39.2 | 10.10.0 | major |
| `tailwindcss` | 3.4.19 | 4.3.3 | major |
| `stripe` | 19.1.0 | 22.6.2 | 3 majors |
| `@supabase/supabase-js` | 2.91.0 | 2.116.0 | minor |
| `zod` | 4.3.6 | 4.6.5 | minor |
| `jest` | 30.2.0 | 30.5.1 | patch |
| `next-auth` | 4.24.14 | 4.24.15 | patch |
| `@types/node` | 24.13.4 | 26.5.1 | **do not upgrade — see §4** |

### Mobile (`mobile-app/`)

| Package | Installed | Latest | Gap |
|---|---|---|---|
| `expo` | 52.0.49 | 57.0.23 | 5 SDK generations |
| `react-native` | 0.76.9 | 0.87.1 | 11 minors |
| `expo-router` | 4.0.22 | 57.0.21 | version scheme changed |
| `react` | 18.3.1 | 19.3.0 | major |
| `zustand` | 4.5.7 | 5.0.15 | major |

Mobile React is 18.3.1 while web is 19.2.3. That split is a consequence of the Expo 52
pin, not an independent decision, and it closes when the Expo ladder reaches an SDK
that carries React 19.

---

## 2. Next.js 15 → 16: what actually breaks here

Source: the official version-16 upgrade guide (nextjs.org, doc version 16.3.5, last
updated 2026-08-25).

Most of the guide does not apply to this repo. Measured:

| Breaking change | Sites in this repo |
|---|---|
| Sync `cookies()` / `headers()` / `draftMode()` removed | **0** |
| Sync `params` / `searchParams` removed | **0** |
| Parallel-route slots now need `default.js` | **0** slots |
| `revalidateTag` needs a second argument | **0** call sites |
| `serverRuntimeConfig` / `publicRuntimeConfig` removed | **0** |
| `images.domains` deprecated | not configured |
| AMP removed | **0** |

The async Request API migration — normally the expensive part of this upgrade — was
already absorbed during the Next 15 work. That leaves four real items:

**2.1 `src/middleware.ts` → `src/proxy.ts` (security-critical).**
The file is the FND-001 deny-by-default auth backstop. Next 16 deprecates the
`middleware` convention in favour of `proxy`, renames the exported function, and
renames the config flags (`skipMiddlewareUrlNormalize` → `skipProxyUrlNormalize`).
The `edge` runtime is **not supported** under `proxy`; only `nodejs`, and it is not
configurable. Any route-matching or auth-guard behaviour change here is a
security regression, so this item gets its own commit, its own `audit:auth` +
`test:auth-negative` run, and a diff review of `PUBLIC_ROUTES.ts` behaviour.

**2.2 `next lint` is removed, and `--rulesdir` goes with it.**
The lint gate is `next lint --rulesdir eslint-rules`, and `eslint-rules/` holds three
project-specific rules that encode real invariants:

- `no-direct-aiml-service.js`
- `no-math-random-in-prod.js`
- `no-raw-number-on-money-fields.js`

ESLint flat config has no `--rulesdir`. These must be repackaged as a local plugin
object and referenced from `eslint.config.js`. This is the item most likely to
silently weaken a gate: if the rules stop loading, lint still exits 0 and the
invariants stop being enforced. Acceptance for this step is not "lint passes" — it
is a mutation check per rule, proving each one still fails code that violates it.

**2.3 Custom webpack config.**
`next.config.js` defines `webpack:` (including a `DefinePlugin`). Next 16 builds with
Turbopack by default and **fails the build** when it finds a webpack config. Opting
out with `next build --webpack` is the honest first move; migrating the config to
Turbopack is a separate, independently verifiable change, not a rider on the upgrade.

**2.4 `next/image` default changes.**
`qualities` now defaults to `[75]`, `minimumCacheTTL` to 4 hours, `imageSizes` drops
16, `maximumRedirects` to 3, and local-IP optimisation is blocked. Needs an audit of
`quality` props before the flip, or images silently change.

---

## 3. Sequencing

The constraint that sets this order: **a failed upgrade must not be able to hide
behind another failed upgrade.** Each step below lands as its own commit, with the
full gate run between steps, so a regression is attributable.

**Stage A — within-major, no API change.** `react` / `react-dom` 19.3.0,
`@supabase/supabase-js` 2.116.0, `zod` 4.6.5, `jest` 30.5.1, `next-auth` 4.24.15.
Gate: lint, type-check, full Jest suite, build. Low risk, and it shrinks the diff
that Stage B has to be judged against.

**Stage B — Next 16.** Items 2.1 to 2.4, in that order, each its own commit.
Gate: the Stage A gate, plus `audit:auth`, `test:auth-negative`, and a fresh
204-route dogfood sweep. The sweep is the load-bearing check — Turbopack and the
routing overhaul change how pages are built and prefetched, and unit tests do not
exercise that.

**Stage C — ESLint 10.** Only after Stage B, because Next 16 already forces the flat
config migration. Doing both at once means a broken lint gate with two candidate
causes.

**Stage D — TypeScript 7.** Trial first, empirically: run `tsc --noEmit` under 7.0.2
without touching `package.json`, and diff the error set against the 5.9.3 baseline.
If the error count is zero, it is a devDependency swap. If not, the delta is the
work, and it is sized from evidence rather than guessed at. TS 7 keeps the `tsc`
bin and declares `node >=16.20.0`, so the runtime is not a blocker.

**Stage E — Tailwind 4.** A config-format rewrite (CSS-first), touching every token.
It is a visual-regression risk across 309 components, and the only honest gate for it
is the overflow-and-render sweep plus a screenshot pass. Not something to interleave.

**Stage F — Stripe 19 → 22.** Three majors on the payments path. CLAUDE.md requires
100% branch coverage on Stripe webhook handlers, so this stage is gated on the money
tests, not the general suite, and on pinning the API version explicitly.

**Stage G — Expo 52 → 57.** Five SDK generations. Expo's supported path is one SDK at
a time (52→53→54→55→56→57), each with its own `expo install --fix` and build check.
Attempting it as a single jump produces a dependency tree nobody can reason about.
This stage also carries `react-native` 0.76 → 0.87 and React 18 → 19 on mobile, and
it needs a device/simulator build per rung — it cannot be verified from unit tests.

---

## 4. Decisions made, with reasons

**`@types/node` stays on 24.x.** Latest is 26.5.1, but the runtime is Node 24.21.0.
Typing against Node 26 would let code compile against APIs that do not exist at
runtime, which converts a type error into a production crash. "Latest" is the wrong
target for this package; "matches the runtime" is the right one.

**Stage G is not attempted unattended.** Each Expo rung needs a real build, and a
broken rung leaves the mobile app unbuildable. This is flagged as requiring a
dedicated session, not silently skipped.

**Turbopack migration is deferred, not refused.** `--webpack` keeps Next 16 honest
while the config migration is evaluated separately. Shipping an untested Turbopack
build config alongside a framework major is two risks priced as one.

---

## 5. Open items

- `npm audit`: 4 critical / 38 high across both workspaces. Several will be resolved
  by the stages above; the residue needs its own triage, because some are transitive
  through `msw` (test-only) and should be classified rather than force-fixed.
- Mobile coverage is 0% against a configured threshold. That is a pre-existing gate
  failure, not caused by any upgrade here.


---

## 6. Execution record — 2026-09-16

### Landed

**Stage A** (`d62c95d`): react/react-dom 19.3.0, zod 4.6.5, next-auth 4.24.15,
jest 30.5.1. tsc 0, lint 0, 935 suites / 18,444 tests, build 20.2s.

jest 30.5.1 needed a real fix rather than a pin. `chat-db-service.test.ts` used
`jest.fn<any>()` 54 times, and in jest 30.5 that generic is the *function* type,
so `any` makes `mockResolvedValue` infer `never`. The mocks now declare what
they are — `(...args: any[]) => Promise<any>` for the query-builder stubs. One,
`range`, had been typed zero-argument while a test asserted
`toHaveBeenCalledWith(20, 29)`; the old `<any>` was hiding that.

**Next 15.5.15 → 15.5.25** (`935c0bb`), a security patch, not a feature bump.
15.5.15 sat inside the vulnerable range for two **unauthenticated RCEs** (Windows
hosts; Image Optimization API with AVIF), four **Middleware / Proxy bypasses**,
and two SSRFs. The middleware ones are the sharpest here — this app's
deny-by-default auth backstop *is* middleware. `npm audit` critical 1 → 0.

### Blocked, with the evidence

**`@supabase/supabase-js` 2.91.0 → 2.116.0 — blocked on MSW 2.x.**
Two MSW-using suites stop resolving and run to their 10s timeout; the full run
goes 22s → 81s. Reverting Supabase alone, with every other bump still applied,
returns those suites to 0.87s — so this is isolated, not inferred. MSW is on
1.3.5 and cannot intercept what the newer client sends. The unblocker is the
MSW 1 → 2 migration, whose request/response API changed wholesale.

**Mobile `npm audit fix` — attempted and reverted.**
It reports 2 critical (`shell-quote`, `tar`) among 51. The non-breaking fix does
clear both criticals (51 → 34 vulns, critical 2 → 0) and leaves `react-native`
at 0.76.9 and `expo` at 52.0.49 — but it pulls `@react-native/*` 0.87.1
sub-packages into an RN 0.76.9 tree. The result is an incoherent dependency
graph: React Native's test renderer breaks with "Trying to detect host component
names triggered the following error", taking **633 of 1,695 tests** and 3 type
errors with it.

That trade is refused. Every mobile finding is in build-time tooling — metro,
the Expo CLI, `shell-quote` as used by metro — none of it ships in the installed
bundle. Breaking the app's entire renderer to improve a dev-time audit number is
the wrong direction. It is genuinely blocked on Stage G (the Expo ladder), which
needs a device build per rung.

Baselines confirmed before and after the revert: mobile tsc 0, 141 suites /
1,695 tests, and `expo export --platform ios` producing an 8.85 MB bundle.

### Still open

Next 16 · TypeScript 7 · Tailwind 4 · ESLint 10 · Stripe 22 · Expo 57 ·
MSW 2 (which gates Supabase).
