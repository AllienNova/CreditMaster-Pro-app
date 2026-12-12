# ADR-0032 — Report Audits read uploaded reports through local extraction and redaction; a ZDR vendor only with consent

- **Status:** Accepted (owner, grilling session 2026-12-12, Q11)
- **Date:** 2026-12-12
- **Deciders:** owner
- **Confidence:** medium (the per-CRA parsers do not exist yet; extraction accuracy is unmeasured)
- **Related:** ADR-0024, ADR-0025, FR-007, R-AG-08 (same rule for tax documents), ADR-0004 (erasure)

## Context

1. With bureau pulls off (ADR-0027), a Report Audit's input is a report the user uploads: Nationwide Bureau PDFs and Specialty Bureau files. They carry SSN or its last four, date of birth, every address, employers and full account numbers.
2. `src/lib/credit-report/credit-report-parser.ts` accepts plain text only, knows three bureaus and defaults to `"experian"` (`:110`); nothing reads a PDF.
3. Vendor retention for model APIs is not yet confirmed in writing (R-OWN-05).

## Decision

We will extract text from uploaded reports on our own backend (OCR only for scanned pages), parse it deterministically per CRA format into structured accounts, inquiries and public records, and replace SSN, DOB, full account numbers (keeping the last four), names and addresses with tokens before any model sees it. A vendor with written ZDR/DPA may parse a format our parser cannot read, only with the user's explicit consent for that upload. Originals are encrypted at rest, deleted after the Case closes plus a retention period set with counsel, and covered by GDPR erasure.

## Rationale

- A Repair Agent needs structure and relationships, not identities; mixed-file reasoning works on tokens ("Address A is not on the profile").
- One rule for every identity-bearing document (tax and credit) is easier to test and explain.

## Alternatives considered

| Alternative | Pros | Cons | Why rejected |
|---|---|---|---|
| Send the PDF to a multimodal model | No parser work | Full identity to a vendor; retention unconfirmed | PII exposure |
| Only accept bureau API pulls | Structured data | Pulls are off (ADR-0027); Specialty Bureaus have no API | Not available |

## Consequences

### Positive
- No identity data reaches a vendor on the default path.

### Negative
- A parser per CRA format, Specialty Bureaus included, is real work and needs fixtures.

### Neutral / follow-ups
- Retention period decided with counsel (CROA 1679c(c) two-year rule for some records).

## Implementation notes

- `src/lib/credit-report/` gains `extract/` (PDF text, OCR) and per-CRA parsers with golden fixtures built from redacted sample reports.
- Redaction is a port guardrail (ADR-0024); a spy test asserts no SSN/DOB/full account number in any vendor payload.

## Revisit triggers

- Parser coverage below 90% of uploads for a CRA after 30 days of beta.
- Written ZDR confirmed by a vendor (fallback could widen).

## References

- CONTEXT.md (Report Audit, Finding, Specialty Bureau); security-findings-part2.md SEC-015, SEC-016.
