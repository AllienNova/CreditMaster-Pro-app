# Fynvita

A consumer financial platform: budgeting, credit repair, paper trading and an AI coach, for US consumers.

## Language

### Credit repair

**Consumer Reporting Agency (CRA)**:
Any company that keeps consumer files and sells reports on them, as the FCRA defines it. The umbrella over Nationwide Bureaus and Specialty Bureaus.
_Avoid_: Bureau (alone), credit agency

**Nationwide Bureau**:
Equifax, Experian or TransUnion.
_Avoid_: The bureaus, big three, major bureau

**Specialty Bureau**:
Any CRA on the CFPB's published list other than a Nationwide Bureau, such as ChexSystems, Early Warning Services, LexisNexis, Innovis, The Work Number or a tenant-screening company. In scope as a Case recipient; its file reaches Fynvita only when the user requests and uploads it.
_Avoid_: Secondary bureau, alternative bureau, minor bureau

**Report Audit**:
An agent's structured examination of a user's credit reports, following the Report Audit Protocol, that produces Findings. It is Fynvita's act and happens before any Repair Protocol starts.
_Avoid_: Investigation, investigative protocol, analysis, scan

**Finding**:
One problem a Report Audit found on a credit report, with its evidence, classified into exactly one Case Type.
_Avoid_: Issue, flag, negative item, disputable item (a Finding may be on an item that is not negative)

**Repair Protocol**:
A reusable, multi-step playbook for one Case Type that repair agents follow so every case of that type is handled the same proven way. Its steps are Remedies and statutory waits, with rules for which step comes next.
_Avoid_: Playbook, agent playbook, workflow, sequence

**Case Type**:
A recognised kind of problem with a credit-report item, defined by what is wrong, not by the kind of item, and having its own Repair Protocol (for example, an account opened through identity theft, or a collection never validated). The kind of item (collection, late payment, inquiry) is an attribute of the Finding.
_Avoid_: Category, dispute type, scenario

**Case**:
One run of a Repair Protocol for one or more Findings of the same Case Type. It holds several Findings only when its protocol says one letter can legally cover them together; otherwise it holds one. It closes when every Finding is resolved or the protocol has no steps left, and records which.
_Avoid_: Dispute (a Case holds Disputes), ticket, matter, file

**Dispute**:
One letter sent to one recipient (a CRA, furnisher, collector, creditor or inquirer) within a Case, with its own status and outcome.
_Avoid_: Case, claim, challenge

**Remedy**:
Any lawful action a Repair Protocol step takes on a Case: a Strategy (letter), a regulator complaint, a file request, or guidance to the user about their rights.
_Avoid_: Action, tactic, step (a step may also be a statutory wait)

**Strategy**:
One letter, to one recipient, on one legal basis (for example, a method-of-verification challenge to a Nationwide Bureau). A Strategy is the letter kind of Remedy; it knows nothing about the steps around it.
_Avoid_: Tactic, template (a template is a fixed letter text a Strategy may use)

**Protocol Library**:
The full, counsel-approved catalogue of Case Types and their Repair Protocols, every step citing the statute or rule it rests on. Nothing without a cited source belongs in it.
_Avoid_: Knowledge base, playbook library, rules

**Prohibited Tactic**:
A credit-repair practice that is illegal or deceptive (for example, a CPN, file segregation, or disputing information the user says is accurate). Listed in the Protocol Library; a Repair Agent refuses it even when the user asks.
_Avoid_: Grey-hat tactic, aggressive strategy

**Goodwill Request**:
A letter asking a creditor, as a courtesy, to remove an accurate negative item. It disputes nothing, so it is never part of a Case.
_Avoid_: Goodwill dispute, goodwill deletion

**Repair Agent**:
An AI agent that runs Report Audits, classifies Findings, drafts Disputes and proposes each next Repair Protocol step. It never opens a Case, spends credits or sends a letter without the user; the user always sends.
_Avoid_: Bot, assistant, repair service

**Reinvestigation**:
A CRA's own review of a disputed item under FCRA §611, with its 30-day clock. Always the CRA's act, never Fynvita's.
_Avoid_: Investigation (when meaning the CRA's), review

### Trading

**Paper Account**:
A simulated brokerage account with no real money; every trade is a simulation.
_Avoid_: Demo account, sandbox account, practice mode

**Linked Brokerage Account**:
A real account the user already owns at a broker of their choice, connected to Fynvita with the user's own authorization (for example, Alpaca Connect).
_Avoid_: Connected broker, external account, BYOB

**Fynvita Brokerage Account**:
A real account opened for the user through Fynvita at a partner broker that is the broker of record and does the identity checks (for example, Alpaca Broker API).
_Avoid_: Fynvita account, managed account, omnibus account

**Strativion Package**:
The canonical corpus of trading laws, policies, workflows and agent contexts that Fynvita's trading code must conform to. Code that disagrees with it is wrong.
_Avoid_: Trading docs, rulebook, spec

**Law of Trading**:
One of the 30 market principles in the Strativion Package, in three tiers (Physics of Price, Scientific Method, Survival and Execution). A principle about markets, never a legal requirement.
_Avoid_: Law (alone, in user-facing text), compliance rule, trading rule

**Mode**:
How much the system may do on a user's behalf: WATCH (observe only), GUIDED (proposes, the user confirms each order) or AUTONOMOUS (places orders within the user's opt-in). The user chooses it.
_Avoid_: Operating level, autopilot

**Admission Gate**:
One of the seven deterministic checks every order must pass before it reaches a broker: data quality, instrument metadata, compliance, risk, portfolio, idempotency, pre-trade risk control.
_Avoid_: Law, filter, guard

**Admission Sequence**:
All seven Admission Gates run in order, server-side; any failed gate rejects the order. Required for every Live Order in every Mode.
_Avoid_: Gate pipeline, checklist

**Live Order**:
An order that would trade real money in a Linked or Fynvita Brokerage Account. Never placed with Fynvita's own broker credentials.
_Avoid_: Real trade, production order
