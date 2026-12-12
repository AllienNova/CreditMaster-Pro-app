# ADR-0019 — Generated letters: the model writes the body; Fynvita signs, dates and addresses it

- **Status:** **Accepted 2026-10-24** (engineering decision, review-1792706547 run, slices 9b and 9c; it extends the owner's Q5 decision for goodwill letters to every letter Fynvita generates)
- **Date:** 2026-10-24
- **Related:** [remediation spec](../review-1792706547-remediation.md) Q5 and slices 5, 9b, 9c; `src/lib/credit-repair/mailing-identity.ts` (the profile read), `src/lib/credit-repair/goodwill-letter.ts` (the body check and date helpers slice 5 introduced)

## Context

Read from the code on 2026-10-24.

1. `POST /api/disputes/generate` asked the external model for a whole dispute letter. The model is reached through the AIML aggregator (`src/lib/aiml-service.ts`), outside Fynvita. The prompt carried the name and address the caller typed, and from /ai-tools the full account number (`ai-orchestrator.ts`, `generateDispute`). Strategy mode filled a missing name with the literal `[YOUR_NAME]` and told the model it was the consumer's name.
2. The optional compliance review sent the finished letter, identity included, to the model again.
3. On mobile, "Use AI to improve" never reached a model: it asked template mode for ids no template has, or a route that does not exist. The mobile profile cannot hold an address, so a mobile user could not complete an identity even if asked.
4. Slice 5 settled the goodwill letter under Q5. The identity comes from the profile, and a profile without it gets 422 `profile_incomplete`. The prompt asks for the body only, and Fynvita composes the rest. The body is refused if it carries a placeholder or its own greeting, sign-off or reference line; a refusal is a 500, and nothing is saved.
5. The bureaus' dispute mailing addresses existed in three copies (`DisputeLetterGenerator.ts`, `inquiry-removal-service.ts`, `fcra-adverse-action.ts`), none with a source.

## Decision

1. **The model writes only the body.** It is told what the dispute is about: the bureau's name, the item as the user or their report describes it, the reason in the user's words, and any strategy guidance. It is told nothing that identifies the consumer or the account: no name, address, SSN, date of birth, phone, email or account digits. That holds for the user's own words too. A field that carries one of these is refused with a 400 that names the field and what to take out, before any credit is checked or the model called (`findIdentifyingText`):
   - a number of seven or more digits, in any script, counted across the spaces, dots, dashes, slashes and brackets that group it (555-1234, 12-34567-89), once dollar amounts, dates that name a day (2024-03-15, 03/15/2024, 10-15-2024) and year ranges are set aside; five or more digits after a word that names an account, grouped the same ways (Account 123456, card no. 12345, account (12345)); after "number", "no." or "#", five or more digits of any shape (Account number 2024-03-15); or an email address;
   - the profile's full name, or two of its words side by side in either order (Ada Lovelace, Lovelace, Ada);
   - a part of the profile's address that places someone (a street line, a PO box, an apartment, a house number with two words after it), or the first three words of a part that starts with a house number, which finds the street in an address saved on one line. Case, spacing, punctuation, the dots of abbreviations (P.O., St.) and the USPS abbreviation of a street suffix, unit word or direction (Street and St, Apartment and Apt, North and N; Publication 28) do not count.

   Full-width letters and digits read as the ones they stand for (NFKC).

   Refused rather than masked: `redactPII` masks with bracketed tokens, and a body that repeats one is a body the check below turns down, a 500 whose reason the user never sees. What passes still goes through `redactPII`. Patterns built from the profile cannot backtrack, since their words and the characters between them share none: the profile is the user's to write, and a backtracking pattern held one request for 18 seconds in review. The account patterns keep what may stand between the word and its digits in one character class, never two side by side: the earlier pattern took 1.8 s on a reason of 2,000 characters that was a field of spaces after "account". Not caught, deliberately: one word of the name on its own, since names share words with ordinary text (Price, Young, Bill); six digits with no account word before them, since 125000 is as often an amount; an address written differently from the profile in more than case, spacing, punctuation and postal abbreviation; a number in a date's shape straight after an account word with no number mark (Account 2024-03-15 reads as a date); and a name the profile does not hold, someone else's for instance.
2. **Fynvita composes the letter around the body.** The frame is the sender block from the profile, the date, the bureau's dispute address, a reference line, the salutation, the body and the signature. The date is the user's own day, accepted within the UTC−12 to UTC+14 window. The reference line names the last four account digits when the user gave them.
3. **The identity comes only from the profile.** An incomplete profile is refused before any credit is checked or any model called: 422 `profile_incomplete`, naming the missing fields. Web and mobile both offer a way to add them.
4. **The body is checked before it is used** (`findBodyProblem`). It is refused when it carries what the frame already prints or a blank to fill in: a placeholder in brackets or braces, or three underscores; a greeting, at a line's start (Dear, Hello, Good morning) or after a sentence (Dear Equifax, To whom it may concern); a sign-off alone on its line, or a closing with a name after it, with or without a comma (Sincerely, Customer; Sincerely Customer); a reference line (Re:, Ref:, Subject:). A failing body is a 500, and nothing is charged or saved.
5. **The compliance review reads the body, never the composed letter.**
6. **The bureaus' dispute addresses live in one module**, with their sources and the date they were read.

## Alternatives considered

| Alternative | Why not |
|---|---|
| Send the identity and redact the model's answer | The data has already left Fynvita; redacting the answer cannot recall it. |
| Keep asking for a name and address on each letter | The same account holder can sign letters with different names, and nothing ties a letter to the profile. This is the gap Q5 closed for goodwill letters. |
| Leave placeholders for the user to fill in | A letter that cannot be mailed as delivered. The review found such letters shipped to users. |
| Mask identifying text in the user's words and send the rest | A mask the model repeats prints in the letter or fails the body check, and the user is told only that the letter could not be written. A refusal says which field and what to take out. `redactPII` alone also missed account numbers of most lengths: it masks only 9-, 10- and 16-digit runs, and 11-digit ones that start with a 1. |

## Consequences

- A user whose profile lacks a full name or an address cannot generate letters until they add them. The mobile profile gains an address field for this.
- A date written as eight digits run together (20240315) is refused as an account number would be. Written as a date, it passes.
- The bureau addresses are a maintained fact. On 2026-10-24, Experian's came from its own dispute page and Equifax's from its own Dispute Request Form. TransUnion's pages refuse automated reads, so its address is the FTC's. Confirm TransUnion's on transunion.com before launch, and re-check all three yearly.
- Slice 9b applies this to AI mode and its callers: the web dispute form, /ai-tools, and mobile's "Use AI to improve". Slice 9c applies it to strategy and template letters and gives strategy inputs one server-owned contract.
