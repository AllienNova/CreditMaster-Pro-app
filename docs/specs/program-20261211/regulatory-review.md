# Regulatory review: credit repair, trading, Plaid data, AI agents

Program 2026-12-11. Author: regulatory domain subagent. Sources checked 2026-12-11 unless marked.
Read-only review; no source edited. This is an engineering compliance map, not legal advice. Every
P0 below needs counsel sign-off before M1 closed beta, because each one is a statutory exposure
that the current "not a credit repair organization / educational only" framing does not remove.

Source status legend: **fetched** = primary text read this session; **search** = confirmed via search
result summaries of primary or professional sources (not the primary text itself); **not fetched** =
cited from the statute or rule by section, unverified this session.

## 0. Headline findings

1. **The "self-service software, not a CRO" framing does not hold.** CROA's definition is functional
   and reaches anyone who sells, *or represents it can provide*, a paid service whose express or
   implied purpose is improving a credit record ([15 USC 1679a(3)](https://www.law.cornell.edu/uscode/text/15/1679a), fetched).
   The Ninth Circuit gave no effect to a written "we are not a CRO" disclaimer and held a credit
   monitoring seller was a CRO on the strength of its ads ([Stout v. FreeScore, 743 F.3d 680 (9th Cir. 2014)](https://law.justia.com/cases/federal/appellate-courts/ca9/10-56887/10-56887-2014-02-21.html), search).
   Fynvita sells "10 AI-powered disputes/month" and "Unlimited AI-powered disputes"
   (`src/lib/payment/stripe-service.ts:156,172`), markets "Find & Fix Credit Errors"
   (`mobile-app/app/onboarding/index.tsx:40`) and "Improve My Credit Score ... boost your score"
   (`mobile-app/app/onboarding/goals.tsx:22-23`), and charges credits per AI letter
   (`src/lib/credits/credit-costs.ts:10-11`, `src/app/api/disputes/generate/route.ts:61,258`).
   Treat Fynvita as a CRO for planning purposes.
2. **A subscription that bills in advance for disputes breaches the CROA advance-fee ban if Fynvita is a
   CRO.** 1679b(b): no CRO may "charge or receive any money ... before such service is fully performed"
   ([1679b](https://www.law.cornell.edu/uscode/text/15/1679b), fetched). Stripe monthly subscriptions and
   prepaid credit packs (`credit-costs.ts:17-38`) collect money before letters are produced. California
   has the same ban with no bond exception (Civ. Code 1789.13(a), search); Texas allows advance fees only
   with a $10,000 bond and registration (Fin. Code 393.101, 393.302, 393.403, search).
3. **Live trading runs every user's order through one platform Alpaca account.** The live path reads
   `ALPACA_API_KEY`/`ALPACA_API_SECRET` from server env (`src/app/api/trading/orders/route.ts:366-383`)
   against `api.alpaca.markets` (`src/lib/trading/brokers/alpaca-broker.ts:137-138`), which is Alpaca's
   Trading API for one's own account; the product for serving end users is Broker API or Connect OAuth
   ([Alpaca: About Broker API](https://docs.alpaca.markets/us/docs/about-broker-api), [Connect API](https://docs.alpaca.markets/us/docs/about-connect-api), search).
   Combined with a per-trade fee (2 credits, `credit-costs.ts:5`, deducted at `orders/route.ts:271-279`),
   which the SEC treats as "a hallmark of broker-dealer activity" ([SEC no-action, Brumberg Mackey & Wall, 2010](https://www.sec.gov/divisions/marketreg/mr-noaction/2010/brumbergmackey051710.pdf), search),
   this is unregistered broker-dealer and custody exposure.
4. **AUTONOMOUS mode is discretionary investment management.** Publisher's exclusion covers only
   impersonal, general-circulation content ([Lowe v. SEC, 472 U.S. 181 (1985)](https://tile.loc.gov/storage-services/service/ll/usrep/usrep472/usrep472181/usrep472181.pdf), search).
   Signals sized to the user's own portfolio and auto-executed in their account are personalized advice;
   SEC staff treats such robo services as advisers with fiduciary, suitability and compliance-program
   duties ([IM Guidance Update 2017-02](https://www.sec.gov/investment/im-guidance-2017-02.pdf), search).
5. **The "30-law compliance engine" is not regulatory compliance.** LAW-01..LAW-30
   (`src/lib/trading/compliance/law-definitions.ts:18-361`) are trading-discipline rules (stop losses,
   regime alignment, revenge trading). The seven regulatory gates (`compliance/gate-runner.ts:87-146`)
   fail open on missing inputs and take key inputs from the client request body.
6. **The PDT gate enforces a rule FINRA has replaced.** SEC approved SR-FINRA-2025-017 on 2026-04-14;
   effective 2026-06-04 with an optional phase-in to 2027-10-20; the PDT definition and $25,000 minimum
   are removed in favor of an intraday margin standard ([SEC Rel. 34-105226](https://www.sec.gov/rule-release/34-105226), [FINRA weekly update 2026-04-15](https://www.finra.org/compliance-tools/weekly-archive/04152026), search).
   `compliance/gates/pdt-gate.ts:1-75` still blocks on day-trade count and cites "FINRA Rule 4210 — Pattern Day Trader".

## 1. Compliance matrix

Status is conditional on Fynvita being a CRO (credit rows) or an adviser/broker (trading rows) where noted.

### 1a. Credit repair

| ID | Requirement | Source | Status | Evidence | Sev | Fix sketch |
|---|---|---|---|---|---|---|
| CR-01 | CRO definition: paid service for express or implied purpose of improving credit, or representing one can provide it; disclaimers do not opt out | [1679a(3)](https://www.law.cornell.edu/uscode/text/15/1679a) fetched; [Stout v. FreeScore](https://caselaw.findlaw.com/court/us-9th-circuit/1658035.html) search; 1679f(a) waiver void (not fetched) | GAP | Disclaimers at `src/components/compliance/Disclosure.tsx:52-66`, `src/app/terms/page.tsx:27-34,199-215`; paid dispute features `stripe-service.ts:155-172`; marketing `mobile-app/app/onboarding/index.tsx:40`, `onboarding/goals.tsx:22-23`, `src/components/landing/AreaExplorer.tsx:82` | P0 | Decide: (a) comply as a CRO (rows CR-02..CR-06), or (b) make every dispute feature free with no consideration tied to it. Drop the "not a CRO" claim either way; it misstates the law to the user. |
| CR-02 | Advance-fee ban: no money before service fully performed | [1679b(b)](https://www.law.cornell.edu/uscode/text/15/1679b) fetched; CA Civ. Code 1789.13(a) search; TX Fin. Code 393.302 search | GAP | Subscriptions bill per period in advance (`stripe-service.ts:150-175`); prepaid credit packs (`credit-costs.ts:17-38`); dispute credits drawn from prepaid balance (`disputes/generate/route.ts:69,258,465`) | P0 | Move dispute letters off the subscription and off prepaid credits. Charge per letter only after the letter is delivered (charge-on-delivery, in arrears), or bill monthly in arrears for letters already produced. Counsel to confirm "fully performed" = letter delivered for a DIY letter tool (unverified interpretation). |
| CR-03 | Pre-contract written disclosure "Consumer Credit File Rights Under State and Federal Law", separate document, signed acknowledgment kept 2 years | [1679c](https://www.law.cornell.edu/uscode/text/15/1679c) fetched | GAP | Statutory title appears nowhere: `grep -rniE "consumer credit file rights" src mobile-app/app mobile-app/src` returned 0 lines; `Disclosure.tsx:52-66` is a paraphrase in a page footer | P0 | Ship the verbatim 1679c statement as its own e-sign step before checkout; persist signed acknowledgment (user, timestamp, version, IP) for 2+ years. |
| CR-04 | Written dated contract with total payments, service description, time estimate, name/address, bold 3-business-day cancel notice + cancellation form; no services until 3 business days after signing | [1679d](https://www.law.cornell.edu/uscode/text/15/1679d) fetched; 1679e (not fetched) | GAP | Terms offer cancel-at-period-end and "No refunds" (`src/app/terms/page.tsx:321-326`); no notice-of-cancellation text in repo (grep for "notice of cancellation" returned 0); AI letters are generated immediately after signup | P0 | CROA contract e-sign flow; hold paid dispute features for 3 business days; cancellation form + full refund within the window. |
| CR-05 | No untrue or misleading representation of services; no fraud or deception | [1679b(a)(3)-(4)](https://www.law.cornell.edu/uscode/text/15/1679b) fetched; FTC substantiation precedent [DoNotPay final order, Feb 2025](https://www.ftc.gov/legal-library/browse/cases-proceedings/donotpay-timeline-item-2025-02-11) search | GAP | Unsourced success rates: `src/lib/disputes/advanced-strategies.ts:271` (72), `:428` (58), served by `src/app/api/disputes/generate/route.ts:515,532`; `src/app/credit-builder/pay-for-delete/page.tsx:63-364` (42-71%), rendered at `:511,705`; "high historical success rate of N%" `src/lib/credit-repair/ai-dispute-analyzer.ts:549-552`; fixed point gains `ai-dispute-analyzer.ts:502-526`; "Up to N points" `src/lib/credit-repair/repair-strategy.ts:426,445,459`. `node scripts/audit-claims.mjs` printed "audit:claims PASSED ... (2 reviewed exception(s))", exit 0: the gate misses numbers held in object fields and interpolated into JSX | P0 | Delete every success rate and point estimate that lacks outcome data. Extend `scripts/audit-claims.mjs` to flag numeric `successRate`/`scoreIncrease` fields and `{x}% success` interpolations. |
| CR-06 | No advising untrue statements to CRAs/creditors; no identity alteration to hide accurate data | [1679b(a)(1)-(2)](https://www.law.cornell.edu/uscode/text/15/1679b) fetched | COMPLIANT (with gap) | No CPN/EIN/new-identity tactics found (grep "CPN\|EIN\|new credit identity" over disputes/credit-repair returned none). Unauthorized-inquiry letters only for creditors the user flags (`src/lib/credit-bureau/inquiry-removal-service.ts:274-285`). Prompts frame disputes as inaccurate items (`src/lib/prompts/dispute-prompts.ts:23`) | P2 | Add a per-letter attestation ("each statement is true to my knowledge"), stored with the letter. |
| CR-07 | Fynvita must not transmit disputes on the user's behalf while claiming not to | Terms promise; CROA "perform" prong of 1679a(3) | GAP | Live route submits to bureaus: `src/app/api/credit-bureau/dispute/route.ts:14,74` -> `src/lib/credit-bureau/credit-bureau-service.ts:725-749` -> `experian-client.ts:172-202`. Terms say Fynvita does NOT "Communicate with credit bureaus on your behalf" (`src/app/terms/page.tsx:214`). Bureau endpoint paths at `experian-client.ts:180-181` unverified against vendor docs | P1 | Disable the route (feature flag off, 404) until a CRO-compliant design exists; reconcile Terms. |
| CR-08 | TSR: telemarketed credit repair may not collect fees until promised results shown in a consumer report issued 6+ months after results | [16 CFR 310.4(a)(2)](https://www.law.cornell.edu/cfr/text/16/310.4) fetched; [CFPB v. Credit Repair Cloud](https://www.consumerfinance.gov/enforcement/actions/daniel-a-rosen-inc-dba-credit-repair-cloud-and-daniel-rosen/) (software vendor, assisting and facilitating, settled Aug 2024) search; Lexington Law $2.7B judgment 2023 search | UNKNOWN (likely N/A) | No telephony sales found; only an SMS nudge stub (`src/lib/ai-personalization/nudge-engine.ts:274-289`). Whether inbound calls answering ads are exempt for credit repair (16 CFR 310.6(b)(5)) is not fetched | P2 | Policy: no phone sales or phone-assisted signup for any dispute feature. Add to launch checklist. |
| CR-09 | FCRA 611 reinvestigation: 30 days (+15), frivolous notice 5 business days, results 5 business days, method of verification within 15 days of request | [15 USC 1681i](https://www.law.cornell.edu/uscode/text/15/1681i) fetched | COMPLIANT | 30-day estimate `src/lib/disputes/dispute-service.ts:156-160`; MOV letter cites 611 correctly `advanced-strategies.ts:409-422` | P3 | Track the 45-day extension and the 15-day MOV clock as separate deadlines (see NC-04). |
| CR-10 | FCRA 605B identity theft block: proof of identity, identity theft report, item ID, statement; block in 4 business days; CRA may rescind for material misrepresentation | [15 USC 1681c-2](https://www.law.cornell.edu/uscode/text/15/1681c-2) fetched | COMPLIANT (with gap) | Requires FTC Identity Theft Report doc (`ai-dispute-analyzer.ts:485`); prompt example cites 4 business days (`dispute-prompts.ts:143`) | P2 | Block generation of identity-theft letters until the user confirms they filed an IdentityTheft.gov or police report; warn that a false claim lets the CRA rescind and is a crime. |
| CR-11 | Reg V direct disputes: furnisher may ignore disputes prepared by or on a form supplied by a CRO | [12 CFR 1022.43(b)(2), (f)](https://www.law.cornell.edu/cfr/text/12/1022.43) fetched | GAP (product risk) | Direct-to-furnisher/collector/creditor letters: `advanced-strategies.ts:573,872,1158` | P2 | If Fynvita is a CRO, route accuracy disputes through the CRA (611, no CRO exception) and tell users furnisher-direct letters may be declined. |
| CR-12 | FCRA 623 furnisher accuracy; FCRA 609 file disclosure; FCRA 604 permissible purpose when Fynvita pulls reports | [1681s-2](https://www.law.cornell.edu/uscode/text/15/1681s-2), [1681g](https://www.law.cornell.edu/uscode/text/15/1681g), [1681b](https://www.law.cornell.edu/uscode/text/15/1681b) not fetched | UNKNOWN | Bureau report pulls exist (`src/lib/credit-bureau/experian-client.ts:92-129`); no written-instruction capture found (grep "permissible purpose\|written instruction" hit only letter text) | P1 | Capture written-instructions consent per pull (604(a)(2)); confirm reseller terms with each bureau. |
| CR-13 | Pay-for-delete letters | Metro 2 (CDIA, not public; unverified) | UNKNOWN | `src/lib/credit-repair/negotiation-service.ts:163,204,283` | P3 | Keep, but state that furnishers often refuse and deletion of accurate data is at their discretion; no success rates (CR-05). |
| CR-14 | State credit-services-organization laws (registration, bond, contract, advance fee) | CA Civ. Code 1789.10-.26; TX Fin. Code ch. 393 (search). Other states unverified | UNKNOWN | No state registration evidence in repo or docs | P1 | 50-state CSO survey by counsel before launch; geo-gate dispute features where not registered. |
| CR-15 | Disclosures present on every surface | Product consistency; CROA 1679b(a)(3) | GAP | Web layouts carry `croa` notice (`src/app/disputes/layout.tsx:4`, `src/app/credit-repair/layout.tsx:4`); no equivalent in `mobile-app/app/dispute/*` or `mobile-app/app/credit-repair/*` (grep "disclos\|croa\|your credit rights" returned 0) | P1 | Port the disclosure to the mobile route group layouts. |

2024-2026 FCRA developments relevant to strategy content (search): the CFPB medical-debt rule was vacated
in Cornerstone Credit Union League v. CFPB (E.D. Tex., July 2025); the data-broker FCRA proposal was
withdrawn May 2025; the CFPB issued an interpretive rule on FCRA preemption of state law on 2025-10-28
([ABA FCRA update 2025](https://www.americanbar.org/groups/business_law/resources/business-lawyer/2026-spring/fair-credit-reporting-act-regulatory-update-2025/)).
Letter content must not claim a federal medical-debt ban.

### 1b. Trading

| ID | Requirement | Source | Status | Evidence | Sev | Fix sketch |
|---|---|---|---|---|---|---|
| TR-01 | Customer orders in customer-owned accounts at a registered BD; no platform-key omnibus trading | Exchange Act 15(a) (not fetched); [Alpaca Broker API](https://docs.alpaca.markets/us/docs/about-broker-api) / [Connect](https://docs.alpaca.markets/us/docs/about-connect-api) search | GAP | `orders/route.ts:366-383` platform env keys, `paperTrading: false`; `alpaca-broker.ts:137-138` Trading API host; `pctt/pctt-trading-service.ts:210-219` same broker class | P0 | Disable the live path now. Re-platform on Alpaca Broker API (per-user accounts, Alpaca KYC, Alpaca as BD) or Connect OAuth (user's own Alpaca account). Store per-user account IDs only. |
| TR-02 | No transaction-based compensation without BD registration | [Brumberg no-action 2010](https://www.sec.gov/divisions/marketreg/mr-noaction/2010/brumbergmackey051710.pdf), [Blass speech 2013](https://www.sec.gov/newsroom/speeches-statements/2013-spch040513dwghtm) search | GAP | `credit-costs.ts:5` (`trade_execution: 2`); deducted per order `orders/route.ts:240-279` | P0 | Remove per-trade charges; flat subscription only, independent of trade count or size. |
| TR-03 | Investment adviser status: personalized advice for compensation requires registration (state or SEC) unless excluded; publisher exclusion needs impersonal, bona fide, general and regular circulation | Advisers Act 202(a)(11) (not fetched); [Lowe v. SEC](https://tile.loc.gov/storage-services/service/ll/usrep/usrep472/usrep472181/usrep472181.pdf) search; [IM 2017-02](https://www.sec.gov/investment/im-guidance-2017-02.pdf) search; Internet adviser exemption 203A-2(e) amended 2024, compliance 2025-03-31 ([SEC compliance guide](https://www.sec.gov/files/rules/final/2024/ia-small-entity-compliance-guide.pdf)) search | GAP | GUIDED: live orders with confirmation (`src/lib/trading/modes/operating-mode-manager.ts:146-153`); AUTONOMOUS auto-execute (`:154-161`, `autonomous/autonomous-executor.ts:31-88`); portfolio-specific sizing laws LAW-05/LAW-10 use the user's portfolio (`compliance/law-applicability.ts:89-94`). Disclaimer "not a recommendation" (`Disclosure.tsx:29-38`) does not change status | P0 | Either (a) register (state RIA, or SEC via the internet adviser exemption if purely digital) with Form ADV, compliance program (206(4)-7), suitability profile, written discretionary authority; or (b) partner with a registered RIA on Alpaca Broker API and keep Fynvita content impersonal; until then, AUTONOMOUS and GUIDED-live off. |
| TR-04 | Suitability / client profile before personalized or discretionary advice | [IM 2017-02](https://www.sec.gov/investment/im-guidance-2017-02.pdf) search | UNKNOWN | Risk-tolerance terms exist in `src/lib/trading/onboarding/broker-kyc-service.ts` and `pctt/explainable-ai.ts`; not verified to gate mode graduation. Graduation uses trade counts and profitability only (`modes/mode-types.ts:216-228`) | P1 | Require a stored investor profile (objectives, horizon, risk tolerance, liquidity) as a graduation criterion. |
| TR-05 | AUTONOMOUS opt-in, kill switch, audit | IM 2017-02 (disclose when algorithm can be overridden) search | COMPLIANT (design) | Explicit opt-in criterion `operating-mode-manager.ts:801-810`; kill switch writes breaker row and sets `autonomous_enabled=false` `autonomous-executor.ts:365-380`; LLM guardrails with audit logging `engines/llm-guardrails.ts:1-9` | P3 | Keep. Add disclosure of override conditions and written discretionary authority. |
| TR-06 | Regulatory pre-trade gates fail closed and use server-side data | Rule 15c3-5 is a BD duty (not fetched); engineering correctness | GAP | Gate inputs from request body: `accountEquity`, `dayTradesInWindow`, `spxChangePct` (`orders/route.ts:195-204`); LULD, Reg SHO, restricted list, 15c3-5 inputs never passed; gates pass on missing data (`gates/mwcb-gate.ts:32-36`, `luld-gate.ts:47-51`, `restricted-list-gate.ts:29-33`, `sec-15c3-5-gate.ts:37`). Only caller is `orders/route.ts:207`; the autonomous path never runs `runAllGates` | P1 | Source inputs server-side (broker account, market data); treat missing input as block; call the same gate runner from the autonomous executor. Rename 15c3-5 gate to "pre-trade risk check": the legal duty sits with the BD. |
| TR-07 | PDT rule replaced by intraday margin standard | [SEC 34-105226](https://www.sec.gov/rule-release/34-105226), [FINRA 2026-04-15](https://www.finra.org/compliance-tools/weekly-archive/04152026), [WilmerHale 2026-04-23](https://www.wilmerhale.com/en/insights/client-alerts/20260423-sec-approves-amendments-to-finra-rule-4210-replacing-day-trading-margin-requirements-with-a-modernized-intraday-margin-standard) search | GAP | `compliance/gates/pdt-gate.ts:1-75` blocks at count + $25k and cites the PDT rule | P1 | Remove app-side PDT logic; read the broker's account restrictions and buying power at order time (field names per broker docs, unverified). Firms may phase in until 2027-10-20, so the broker's response is authoritative. |
| TR-08 | "30-law compliance engine" naming | FTC Act 5 / 1679b-style misrepresentation risk (analogy) | GAP | `compliance/law-definitions.ts:18-361` are trading heuristics; `CLAUDE.md` calls it a "30-law compliance engine" | P2 | Rename to "trading rules" in UI and docs; reserve "compliance" for the regulatory gates. |
| TR-09 | FINRA 2210 communications | [FINRA Rule 2210](https://www.finra.org/rules-guidance/rulebooks/finra-rules/2210) not fetched | UNKNOWN (N/A unless BD or partner contract) | Fynvita is not a FINRA member | P2 | Expect the partner BD to require review of trading marketing; route copy through the claims gate. |
| TR-10 | Reg BI (BDs) / adviser fiduciary duty | 17 CFR 240.15l-1 not fetched | UNKNOWN (N/A until registered or partnered) | n/a | P2 | Decided by TR-03 outcome. |
| TR-11 | Paper vs live disclosure; hypothetical performance | Advisers Act Marketing Rule 206(4)-1 if registered (not fetched) | GAP (mobile) | Web trading disclosure covers simulated fills (`Disclosure.tsx:29-38`, `src/app/trading/layout.tsx`); mobile has one "simulated" line in `mobile-app/src/components/trading/OrderEntrySheet.tsx:432`; backtests sold as a feature (`credit-costs.ts:6-7`) | P2 | Mobile disclosure parity; label backtests and paper P&L as hypothetical everywhere. |
| TR-12 | SEC predictive data analytics rule | Withdrawn 2025-06-12, Rel. 33-11377 / 90 FR 25531 ([Dechert](https://www.dechert.com/knowledge/onpoint/2025/6/sec-withdraws-significant-number-of-rule-proposals.html)) search | N/A | No specific AI-conflicts rule in force; Advisers Act 206 and Reg BI still apply if registered | P3 | Disclose that agents do not favor any product Fynvita is paid for (affiliate offers in `src/lib/commerce`). |

### 1c. Plaid data

| ID | Requirement | Source | Status | Evidence | Sev | Fix sketch |
|---|---|---|---|---|---|---|
| PL-01 | GLBA Safeguards Rule: written program, Qualified Individual, risk assessment, encryption, MFA, incident response, annual board report, testing | 16 CFR 314.4 (not fetched; FTC guidance) | GAP (program) / COMPLIANT (encryption) | Plaid access tokens encrypted at rest (`src/lib/financial/plaid-service.ts:29-34,307-344`); itemRemove on disconnect (`:523-590`). No written information security program found in `docs/` (grep "qualified individual\|information security program\|WISP" matched only trading manuscripts) | P1 | Write the WISP, name the Qualified Individual, document risk assessment and incident response. |
| PL-02 | FTC notification within 30 days of discovery for unencrypted data of 500+ consumers (effective 2024-05-13) | 16 CFR 314.4(j); [FTC blog 2024-05](https://www.ftc.gov/business-guidance/blog/2024/05/safeguards-rule-notification-requirement-now-effect) search | GAP | Breach code handles only a GDPR 72-hour clock (`src/lib/compliance/gdpr-ccpa.ts:363`) | P1 | Add an FTC notification path and 500-consumer threshold to the breach workflow. |
| PL-03 | MFA for any individual accessing customer information | 16 CFR 314.4(c)(5) (not fetched) | UNKNOWN | MFA is enrolment-conditional (`src/lib/auth/api-guard.ts:89-101`) | P2 | Require MFA for staff and admin access at minimum; counsel to confirm scope for end users. |
| PL-04 | GLBA privacy notice (Reg P / FTC Privacy Rule) | 12 CFR 1016 (not fetched) | UNKNOWN | Privacy policy has CCPA-style opt-out (`src/app/privacy-policy/page.tsx:508`), no GLBA notice language | P2 | Add GLBA initial/annual privacy notice content. |
| PL-05 | CFPB 1033 personal financial data rights | 12 CFR 1033 (2024 final rule); enforcement enjoined E.D. Ky. 2025-10-29; reconsideration ANPR Aug 2025; Sixth Circuit abeyance 2026-03-30; NPRM sent to OIRA Aug 2026; no Federal Register revision as of 2026-11-20 ([Cozen 2026](https://www.cozen.com/news-resources/publications/2026/section-1033-compliance-date-open-banking-rule-enjoined-and-under-reconsideration), [CRS IF13117](https://www.congress.gov/crs-product/IF13117)) search; December 2026 status unverified | N/A today | Plaid is sandbox per BRIEF | P3 | Design to the 2024 rule's third-party duties anyway (authorization disclosure, purpose limit, annual reauthorization, deletion on revocation); cheap now, and NY bills A10640/S9483 may impose similar duties (search). |

### 1d. AI agents

| ID | Requirement | Source | Status | Evidence | Sev | Fix sketch |
|---|---|---|---|---|---|---|
| AG-01 | No unsubstantiated performance claims for AI output | [FTC DoNotPay order](https://www.ftc.gov/legal-library/browse/cases-proceedings/donotpay-timeline-item-2025-02-11) search; 1679b(a)(3) | GAP | See CR-05 | P0 | Same as CR-05. |
| AG-02 | Human in the loop on disputes: the consumer reviews and sends | CROA framing; 1679b(a)(1) | COMPLIANT (except CR-07) | "Send" only sets status (`src/lib/disputes/dispute-service-db.ts:233-255`); response names the model (`disputes/generate/route.ts:8,271`) | P1 | Close CR-07; add the attestation in CR-06. |
| AG-03 | Compliance review of AI letters on by default | Internal control | GAP | `reviewCompliance` optional, default off (`disputes/generate/route.ts:180-182,245-246`) | P2 | Default on; block delivery on a failed review. |
| AG-04 | Record keeping of agent outputs (letters, recommendations, executions) | CROA 1679c(c) 2-year retention for acknowledgments; Advisers Act 204-2 if registered (not fetched) | UNKNOWN | No persistence of the generated letter found in `disputes/generate/route.ts` (grep for `.insert` returned none); autonomous executions are logged (`autonomous-executor.ts:373,416`) | P2 | Append-only agent ledger (see NC-07). |
| AG-05 | Human in the loop on trades | IM 2017-02 search | COMPLIANT (design) | GUIDED `requiresConfirmation: true` (`operating-mode-manager.ts:151`); AUTONOMOUS requires opt-in (TR-05) | P3 | Gated by TR-03. |

## 2. New capability candidates, compliant by design (hypothesis)

Each is a hypothesis to validate with counsel and the owner; none is built.

- **NC-01 Free FCRA dispute kit (hypothesis).** Template letters at no charge with no consideration tied
  to them (template mode is already free and model-free: `disputes/generate/route.ts:5,119`). With no
  payment, the CRO definition's "in return for the payment of money" element is absent.
- **NC-02 Pay-on-delivery AI letters (hypothesis).** Per-letter charge captured only after the letter
  is delivered, behind a 1679c disclosure step, 1679d e-contract and 3-business-day hold. Removes
  CR-02/03/04 if counsel agrees delivery is full performance.
- **NC-03 Identity theft 605B kit (hypothesis).** Guides the user to file at IdentityTheft.gov, then
  assembles the four 1681c-2(a) items and a 4-business-day follow-up reminder.
- **NC-04 FCRA deadline tracker (hypothesis).** 30/45-day 611 clocks, 5-business-day results notice,
  15-day MOV clock, and a Reg V routing helper (CRA vs furnisher). Facts about statutory deadlines,
  not outcome claims.
- **NC-05 Impersonal market briefings (hypothesis).** Same content to every user on a regular schedule,
  no portfolio-specific sizing, to stay inside the publisher's exclusion while TR-03 is open.
- **NC-06 Bring-your-own-broker via Alpaca Connect (hypothesis).** User authorizes their own Alpaca
  account by OAuth; user places every order; flat subscription; no per-trade fee. Commercial apps need
  Alpaca written approval (search).
- **NC-07 Agent decision ledger (hypothesis).** Append-only record per agent action: inputs hash,
  model and framework (fits the AgentRuntime port in BRIEF decision 1), output, user approval,
  timestamps. Serves CROA retention, Advisers Act books and records if registered, and incident review.
- **NC-08 Consent and data-rights center for Plaid (hypothesis).** Shows each connection's purpose,
  last refresh, one-click revoke (existing itemRemove path) and annual reauthorization, mirroring the
  2024 1033 third-party duties.

## 3. Not verified this session

Primary text not fetched: 1679e, 1679f, 1681b, 1681g, 1681s-2, 16 CFR 310.6(b)(5), 16 CFR 314.4(c)(5),
12 CFR 1016, Advisers Act 202(a)(11) and 204-2, 17 CFR 240.15l-1, FINRA 2210, Rule 15c3-5. December 2026
1033 status. State CSO laws beyond CA and TX. Bureau dispute API paths in `src/lib/credit-bureau/*`.
Broker response field names for margin restrictions. Whether Alpaca has approved any Fynvita app.
