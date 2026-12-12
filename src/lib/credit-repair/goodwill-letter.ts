/**
 * The goodwill letter as the user signs and mails it.
 *
 * The model writes only the body. The sender's name and address, the date,
 * the account reference, the greeting and the signature are set here from
 * what the user saved, so none of them is sent to the external model and
 * none of them can be paraphrased, misspelled or invented by it. Until
 * 2026-10-23 the model was given the name and the account number and asked
 * for the whole letter; the route passed the user's email address as the name.
 */

import { formatCalendarDate } from "@/lib/letters/letter-parts";
import type { MailingIdentity } from "./mailing-identity";

/** How long the customer has held the account, as the form asks it. */
export const CUSTOMER_FOR_VALUES = ["<1", "1-2", "3-5", "5+"] as const;
export type CustomerFor = (typeof CUSTOMER_FOR_VALUES)[number];

/** The customer's other late payments with this creditor, as the form asks it. */
export const OTHER_LATE_PAYMENTS_VALUES = ["none", "1-2", "3-5", "6+"] as const;
export type OtherLatePayments = (typeof OTHER_LATE_PAYMENTS_VALUES)[number];

/** The same answers in the words the model is given. */
export const CUSTOMER_FOR_WORDS: Record<CustomerFor, string> = {
  "<1": "less than a year",
  "1-2": "1 to 2 years",
  "3-5": "3 to 5 years",
  "5+": "more than 5 years",
};

export const OTHER_LATE_PAYMENTS_WORDS: Record<OtherLatePayments, string> = {
  none: "none",
  "1-2": "one or two",
  "3-5": "three to five",
  "6+": "six or more",
};

export interface GoodwillLetterParts {
  sender: MailingIdentity;
  /** The day the letter is dated, YYYY-MM-DD. */
  letterDate: string;
  creditorName: string;
  /** The last four digits of the creditor's account number. */
  accountLast4: string;
  /** What the model wrote, already checked by findBodyProblem. */
  body: string;
}

export function composeGoodwillLetter(parts: GoodwillLetterParts): string {
  return [
    `${parts.sender.fullName}\n${parts.sender.address}`,
    formatCalendarDate(parts.letterDate),
    parts.creditorName,
    `Re: Request for a goodwill adjustment, account ending in ${parts.accountLast4}`,
    `Dear ${parts.creditorName},`,
    parts.body,
    `Sincerely,\n\n${parts.sender.fullName}`,
  ].join("\n\n");
}
