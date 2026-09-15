# Node 24 upgrade verification

Date: 2026-09-13. Branch: `codex/verification-local-foundation`.

The project runtime upgrade to Node.js 24.21.0 is implemented and verified locally. Deployment, mobile coverage, dependency security, and GPT-6 Astra activation are not complete. Existing unrelated working-tree changes were preserved.

## Changes

- Installed Node.js 24.21.0 with npm 11.19.0 through nvm. Added `.nvmrc`; web and mobile manifests require `24.x`.
- Aligned all seven CI setup-node steps with `.nvmrc`, pinned all three EAS profiles to 24.21.0, and updated web and trading Docker bases. Trading bundling now targets Node 24.
- Added `.dockerignore` to exclude host dependencies, environment files, generated output, and local tooling from build contexts.
- Refreshed both lockfiles. Updated `@types/node` to `^24.13.4` and OpenAI to `6.0.0`, resolving the older SDK's optional Zod 3 peer conflict with the project's Zod 4. Removed obsolete OpenAI Node shims and explicitly added the node-fetch v2 types used by existing code.
- Updated the installed Vercel CLI to 59.16.0 and aligned runtime documentation.
- Repaired four stale assertions in two web test files: notification ownership lookups now return the owned ID, and budget period checks read the shared validation schema. Ownership denial and database/type/schema consistency checks remain intact.

Node 24 was selected as an active LTS release with support through April 2028. Node 22 has a shorter remaining support window. Vercel supports `24.x` and applies its own patch updates. Sources: [Node release schedule](https://github.com/nodejs/Release#release-schedule), [Vercel Node versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

## Observed results

All checks below ran under Node 24.21.0. Jest was explicitly run with `NODE_ENV=test`.

| Check | Result |
| --- | --- |
| Clean web and mobile `npm ci` | PASS |
| Web and mobile lint | PASS with warnings |
| Web and mobile TypeScript | PASS |
| Web Jest | PASS: 931 suites, 18,369 tests; 2 suites and 20 tests skipped |
| Next.js production build | PASS |
| Mobile Jest assertions | PASS: 141 suites, 1,695 tests |
| Mobile Jest overall command | FAIL: coverage below configured thresholds |
| Expo production export, Android/iOS/web | PASS |
| Native sharp image processing and esbuild transpilation | PASS |
| Standalone production server liveness | PASS: HTTP 200, `alive: true` |
| Web Docker image build and runtime liveness | PASS: Node 24.21.0, HTTP 200, `alive: true` |
| Web dependency audit | FAIL: 39 findings, including 2 critical and 20 high |
| Mobile dependency audit | FAIL: 54 findings, including 2 critical and 18 high |

Mobile coverage was 41.26% statements, 36.08% branches, 38.15% functions, and 41.93% lines. Required thresholds are respectively 80%, 60%, 60%, and 80%. Dependency remediation remains necessary, including critical Next.js/next-auth findings in the web lockfile. No forced framework upgrades were applied.

## Reproduction and limits

Run `nvm use` in the repository before installing or testing. The machine's default Node selection remains unchanged.

```bash
nvm use
npm ci
npm run lint
npx tsc --noEmit
NODE_ENV=test npm test -- --runInBand
npm run build
npm audit
```

Run the corresponding install, lint, type, test, and audit commands inside `mobile-app`. Expo export used `NODE_ENV=production EXPO_OFFLINE=1 npx expo export --platform all` with output under `/tmp`.

Command logs and audit JSON are stored temporarily at `/tmp/fynvita-node24-*`; those files are not durable repository artifacts. Smoke servers and containers were stopped after verification.

The trading image was updated but not built. Liveness checks do not establish database, RLS, external-service readiness, browser behavior, deployed Vercel behavior, or remote EAS build success. No deployment or paid model request was made.

OpenAI SDK 6 compatibility is established for the existing application. Its reasoning types do not include Astra's `xhigh` or `max` settings. Astra adapters, routing, evaluations, account-access checks, and activation remain work in the [Astra migration plan](../specs/gpt-6-astra-migration-plan.md).
