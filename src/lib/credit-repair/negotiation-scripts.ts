/**
 * The pay-for-delete call script, email and letter.
 *
 * They are signed with the name and address in the user's profile, offer the
 * percentage the user chose, and claim financial hardship only when the user
 * said so. They used to be signed with the account email, always offer 40%,
 * and always claim hardship.
 */

import { formatCalendarDate } from "@/lib/letters/letter-parts";
import type { MailingIdentity } from "./mailing-identity";

export interface NegotiationScriptRequest {
  sender: MailingIdentity;
  email: string;
  /** The collector's account or reference number, as the user typed it. */
  reference: string;
  agency: string;
  originalCreditor?: string;
  currentBalance: number;
  /** The amount offered, already worked out from `offerPercentage`. */
  offerAmount: number;
  offerPercentage: number;
  /** True only when the user confirmed it. */
  financialHardship: boolean;
  /** YYYY-MM-DD */
  letterDate: string;
}

export interface NegotiationScripts {
  phoneScript: string;
  emailScript: string;
  letterScript: string;
}

const HARDSHIP =
  "I am experiencing financial hardship and am unable to pay the full balance. ";

type ScriptText = Omit<
  NegotiationScriptRequest,
  "currentBalance" | "offerAmount" | "financialHardship"
> & { balance: string; offer: string; hardship: string };

function phoneScript(text: ScriptText): string {
  const { sender, reference, agency, balance, offer, offerPercentage } = text;
  return `PHONE NEGOTIATION SCRIPT FOR PAY-FOR-DELETE

IMPORTANT: Record the call (if legal in your state) or take detailed notes.

Opening:
"Hello, my name is ${sender.fullName}. I'm calling about account number ${reference} with ${agency}. I'd like to discuss settling this account."

Wait for response, then:

"I understand the current balance is ${balance}. I'm prepared to settle this account today, but I need something in return."

Pause for response.

The Ask:
"I'm willing to pay ${offer} (${offerPercentage}% of the balance) if you agree to delete this account from my credit reports entirely. This is called a pay-for-delete agreement."

If they say they can't do that:
"I understand that's your policy, but I'm only interested in settling if the account will be removed from my credit reports. Otherwise, I'll need to consider other options."

If they agree:
"Great! I need this agreement in writing before I make any payment. Can you email or mail me a letter on company letterhead stating that upon receipt of ${offer}, you will delete this account from all three credit bureaus?"

NEVER pay before getting written agreement!

If they counter-offer:
"I appreciate the counter-offer, but ${offer} is my maximum budget. Can you work with that amount if I pay today?"

Closing:
"Once I receive the written agreement, I'll send payment via [certified check/money order]. Please confirm the mailing address."

REMEMBER:
- Be polite but firm
- Never admit the debt is yours
- Never give bank account information
- Get everything in writing
- Don't pay until you have written agreement`;
}

function emailScript(text: ScriptText): string {
  const { sender, email, reference, agency, originalCreditor } = text;
  const { balance, offer, offerPercentage, hardship } = text;
  const origin = originalCreditor
    ? `, which was originally with ${originalCreditor}`
    : "";
  return `Subject: Settlement Offer for Account ${reference}

Dear ${agency} Collections Department,

I am writing regarding account number ${reference}${origin}.

I understand the current balance is ${balance}. ${hardship}I am prepared to settle this account.

I am offering to pay ${offer} (${offerPercentage}% of the balance) as payment in full, with the following conditions:

1. Upon receipt of payment, ${agency} will delete this account from all three credit bureaus (Experian, Equifax, and TransUnion)
2. ${agency} will provide written confirmation of this agreement before payment is made
3. ${agency} will not sell or transfer this debt to another agency
4. This settlement will be reported as "paid in full" or deleted entirely

If you agree to these terms, please send me a written agreement on company letterhead to:

${sender.address}

Or email to: ${email}

Once I receive the written agreement, I will send payment via certified check within 5 business days.

Please respond within 7 days to confirm acceptance of this offer.

Sincerely,
${sender.fullName}`;
}

function letterScript(text: ScriptText): string {
  const { sender, email, reference, agency, originalCreditor } = text;
  const { balance, offer, offerPercentage, hardship, letterDate } = text;
  const origin = originalCreditor
    ? `\n    Original Creditor: ${originalCreditor}`
    : "";
  return `${sender.fullName}
${sender.address}

${formatCalendarDate(letterDate)}

${agency}
[Collection Agency Address]

RE: Account Number ${reference}${origin}

Dear Sir or Madam,

I am writing to propose a settlement for the above-referenced account, which currently has a balance of ${balance}.

${hardship}I am prepared to offer ${offer} (${offerPercentage}% of the current balance) as payment in full settlement of this account.

This offer is contingent upon the following conditions:

1. DELETION FROM CREDIT REPORTS: Upon receipt of payment, ${agency} agrees to request deletion of this account from all three major credit bureaus (Experian, Equifax, and TransUnion). This is commonly known as a "pay-for-delete" agreement.

2. WRITTEN CONFIRMATION: ${agency} will provide written confirmation of this agreement on company letterhead before any payment is made.

3. NO FURTHER COLLECTION: ${agency} agrees not to sell, transfer, or assign this debt to any other party.

4. PAYMENT METHOD: Payment will be made via certified check or money order within 5 business days of receiving written confirmation of this agreement.

5. FINAL SETTLEMENT: This payment represents full and final settlement of this account, and ${agency} agrees to report this account as "paid in full" or delete it entirely.

Please respond to this offer within 14 days. If I do not receive a response, I will assume this offer has been declined and will explore other options.

You may respond by mail to the address above or by email to ${email}.

I look forward to resolving this matter amicably.

Sincerely,

${sender.fullName}`;
}

export function composeNegotiationScripts({
  currentBalance,
  offerAmount,
  financialHardship,
  ...rest
}: NegotiationScriptRequest): NegotiationScripts {
  const text: ScriptText = {
    ...rest,
    balance: `$${currentBalance.toFixed(2)}`,
    offer: `$${offerAmount.toFixed(2)}`,
    hardship: financialHardship ? HARDSHIP : "",
  };
  return {
    phoneScript: phoneScript(text),
    emailScript: emailScript(text),
    letterScript: letterScript(text),
  };
}
