# ADR-0020 — Strategy and template letters: the server declares each letter's inputs and recipient

- **Status:** **Accepted 2026-10-24** (engineering decision, review-1792706547 run, slice 9c; it applies ADR-0019 to the two letter modes that slice 9b left)
- **Date:** 2026-10-24
- **Related:** [ADR-0019](0019-generated-letters-model-writes-the-body.md); [remediation spec](../review-1792706547-remediation.md) slice 9c; `src/lib/disputes/advanced-strategies.ts`, `src/lib/prompts/dispute-templates.ts`, `src/app/api/disputes/generate/route.ts`

## Context

Read from the code on 2026-10-24.

1. **Strategy mode** fills each strategy's `aiPrompt` with the client's `variables`, replacing only the first `{KEY}` of each, and sends the result to the external model through `generateDispute`, together with `YOUR_NAME` and `YOUR_ADDRESS`. Two prompts take `{ACCOUNT_NUMBER}`. Nothing checks the keys. The mobile screen keeps its own list of fields per strategy, and it sends 7 of the 25 keys the prompts read, so the prompts go out with literal `{PLACEHOLDERS}`.
2. Three of the seven strategies are not letters to a bureau. `furnisher_direct` goes to the furnisher (FCRA §623), `debt_validation` to the collector (FDCPA §809(b)), and `hybrid_goodwill` to the creditor. Fynvita holds no address for any of them.
3. **Template mode** calls no model. It substitutes the client's values into a fixed letter, the user's name, address, the date and the bureau's name and address included, and reports `missingPlaceholders` only from each template's declared list. The first template's letter also carries `[LAST_4_SSN]`, which no list declares, so it reaches the user unfilled. The first four templates carry `?` where `§` and the bullets belong (32 citations such as `?611(a)`, 27 bullet lines), present since the file was added.
4. The mobile template screen reads `letter`, which the route does not send, and shows a letter it builds on the device whenever the server's is missing, as if it were the server's.

## Decision

1. **Each strategy declares its letter.** `recipient`: `bureau`, or `company` with the role the letter addresses (furnisher, collection agency, creditor) and the input that holds the company's name. `subject`: the reference line. `inputs`: key, label, maximum length, and whether it is required. A strategy's prompt reads exactly its declared inputs, and every prompt for a bureau letter reads `BUREAU_NAME`, so the model knows who it writes to; a test holds every prompt to its declaration.
2. **No input identifies the consumer.** There is no name, address or account-number input. `BUREAU_NAME` is filled from the bureau the request names. The account's last four digits are a request field that only the frame reads: the reference line names them whenever the user gives them, as every letter's frame does.
3. **The route accepts only declared inputs.** An unknown key, a missing required input, or a value that is not text or is too long is a 400 naming the key. A value that identifies the consumer is refused with a 400 naming the input, before credits or the model (`findIdentifyingText`, ADR-0019 decision 1). Every occurrence of a key is filled, and what passes goes through `redactPII` before the model sees it.
4. **The recipient block is Fynvita's.** A bureau letter needs `bureau` and takes the bureau's dispute address from the one module (ADR-0019, decision 6). A company letter takes the company's name from its declared input and its mailing address from `recipientAddress`, up to 300 characters, which only the frame reads; the strategy DTO declares that field as `letter.recipientAddress`. Each letter refuses the other's field with a 400, so a field it does not read is never silently ignored. The company is not the consumer, so its name may reach the model.
5. **Strategy letters are composed as AI letters are.** The model writes the body, which is checked; the frame comes from the profile; an incomplete profile is a 422 before credits or the model (ADR-0019, decisions 2–5).
6. **One letter, one price.** A strategy letter goes to one recipient, so it costs one letter (`dispute_letter_single`). The request's `allBureaus`, which priced three letters and wrote one, and `scenario`, which chose a strategy inside the letter request, are no longer read; `POST /api/disputes/recommend-strategy` recommends strategies.
7. **Statutes, never court cases.** The prompts and the templates cite laws by section only. A model asked for case law invents citations, and the user mails them; two prompts asked for it and no longer do. The mixed-file template claimed unnamed Supreme Court and Circuit holdings; the sentence is removed.
8. **One template catalogue.** `src/lib/prompts/dispute-templates.ts` is the catalogue, served by `/api/disputes/templates` and `/api/disputes/templates/[id]` through a DTO that declares each template's inputs (label, limit, required) the way strategies do. `src/lib/disputes/letter-templates.ts`, a second catalogue with other ids, is deleted.
9. **Templates take their frame from the server.** The route fills `[YOUR_NAME]`, `[YOUR_ADDRESS]`, `[DATE]` and `[BUREAU_ADDRESS]` from the profile, the user's date and the address module. The bureau's address block opens with its name, so the templates no longer carry `[BUREAU_NAME]`, and the `[CITY_STATE_ZIP]` line is gone because the profile keeps the whole address in one field. A template names the account by `[ACCOUNT_LAST4]`, from the request's last four digits, never by a full account number. An incomplete profile is a 422. The client sends only the template's declared inputs; a missing required one or an undeclared one is a 400 naming it. An optional input left blank drops its line, so nothing prints unfilled.
10. **Mobile renders what the server declares.** The strategy and template DTOs carry the declarations. The mobile screens build their forms from them, never from a list of their own. They read `disputeLetter` and never present a letter built on the device as the server's. A template also declares the input that names the disputed item (`letter.itemInput`, always a required input), so a dispute saved with its letter is titled with what the user gave, never with a placeholder such as "Unknown".
11. A strategy letter costs credits, so the mobile request is never queued offline or retried (slice 9b's rule for AI letters).

## Alternatives considered

| Alternative | Why not |
|---|---|
| Address every strategy letter to a bureau | Three strategies exist to write to someone else. A letter to the wrong recipient is not the strategy's letter. |
| Let the model write the recipient block | The model has no address for the company, so it would invent one or leave a placeholder. |
| Keep each client's own list of fields | That is how the mobile list drifted from the prompts. The server is the only place the prompt and its inputs live together. |
| Restructure every template into a body and a frame | It meets the same rule with a rewrite of every template. Filling the frame keys server-side meets it and leaves the vetted letter text alone. |

## Consequences

- A strategy that writes to a company asks the user for that company's mailing address, which Fynvita cannot know.
- Template letters are signed and addressed like every other letter. Inputs that a template needs and the profile does not hold, such as a date of birth or the last four digits of an SSN, stay optional template inputs. They are typed for each letter, fill only that letter, and never reach a model, because template mode calls none. Whether a bureau letter should carry them at all is the owner's call.
- The strategy letters' wording, and the statutes they cite, need a lawyer's review before launch (owner item).
- Old clients that send undeclared keys get a 400 naming the key. There are no users yet.
