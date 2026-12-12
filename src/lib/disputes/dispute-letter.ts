/**
 * The dispute letter as the user signs and mails it (ADR-0019).
 *
 * The model writes only the body. The sender's name and address come from the
 * profile and the bureau's dispute address from one sourced module, so none of
 * them is sent to the external model and none of them can be paraphrased,
 * misspelled or invented by it. Until 2026-10-24 the model was given the name,
 * the address and the account number the caller typed and asked for the whole
 * letter.
 */

import type { Bureau } from "@/types/credit-bureau";
import { BUREAU_DISPUTE_ADDRESSES } from "@/lib/credit-bureau/dispute-addresses";
import type { MailingIdentity } from "@/lib/credit-repair/mailing-identity";
import { formatCalendarDate } from "@/lib/letters/letter-parts";

export interface LetterParts {
  sender: MailingIdentity;
  /** The day the letter is dated, YYYY-MM-DD. */
  letterDate: string;
  /** Who the letter is mailed to: the name, then the address's lines. */
  recipient: string;
  /** The reference line, e.g. "Re: Request for validation of debt". */
  subject: string;
  /** The last four digits of the account, when the user gave them. */
  accountLast4: string | null;
  /** What the model wrote, already checked by findBodyProblem. */
  body: string;
}

export interface DisputeLetterParts extends Omit<LetterParts, "recipient" | "subject"> {
  bureau: Bureau;
}

const REFERENCE = "Re: Request for reinvestigation of disputed information";

/** Any letter Fynvita composes around a model-written body (ADR-0019, ADR-0020). */
export function composeLetter(parts: LetterParts): string {
  return [
    `${parts.sender.fullName}\n${parts.sender.address}`,
    formatCalendarDate(parts.letterDate),
    parts.recipient,
    parts.accountLast4
      ? `${parts.subject}, account ending in ${parts.accountLast4}`
      : parts.subject,
    "To whom it may concern:",
    parts.body,
    `Sincerely,\n\n${parts.sender.fullName}`,
  ].join("\n\n");
}

/** A dispute letter to a bureau, at its dispute address. */
export function composeDisputeLetter({ bureau, ...parts }: DisputeLetterParts): string {
  return composeLetter({ ...parts, recipient: BUREAU_DISPUTE_ADDRESSES[bureau], subject: REFERENCE });
}
