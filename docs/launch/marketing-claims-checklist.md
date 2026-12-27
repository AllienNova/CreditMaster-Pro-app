# Marketing claims — launch checklist

The public site (/, /features, /pricing, /about, /credit, /invest,
/financial-hub, /loans, /help) and `mobile-app/store-metadata.json` describe
Fynvita **as it will be at launch**. Before the site goes live, each feature
below must be live in production. If one slips, change the copy (or, for
plans, add the id to `COMING_SOON_PLANS` in `src/lib/pricing.ts`).

| Claim on the site | Must be true at go-live | Where it lives in code |
|---|---|---|
| Monitoring from Experian, Equifax **and** TransUnion | All three bureau connections live (onboarding no longer shows "Coming soon") | `src/app/onboarding/connect/page.tsx`, `src/lib/credit-bureau/*` |
| Family Duo / Family / Family Plus with 2/3/5 members, private dashboards, family dashboard, shared goals | Member invites + per-member dashboards shipped; plans purchasable | `src/lib/financial/household-service.ts` (unused today), `src/app/goals/shared` |
| Live trading & fractional shares through a connected brokerage | Alpaca/DriveWealth live with partner agreement, KYC and disclosures | `src/lib/trading/brokers/*` |
| Identity & dark-web monitoring with alerts | A monitoring provider integrated (today `/identity` has no backend) | `src/app/identity/*` |
| iOS and Android apps in the stores | Store listings live; set `NEXT_PUBLIC_APP_STORE_URL` and `NEXT_PUBLIC_PLAY_STORE_URL` so the badges link | `src/app/page.tsx` (`APP_STORE_LINKS`), `mobile-app/eas.json` |
| Every plan includes every tool; plans differ by AI credits | Credit metering unchanged (`CREDIT_COSTS`, `TIER_CREDITS`) | `src/lib/credits/credit-costs.ts` |

Never claimed (and blocked by `npm run audit:claims`): user counts, ratings,
testimonials, score or savings outcomes, success rates, guarantees, free
trials, SOC 2 or other certifications unless evidenced.
