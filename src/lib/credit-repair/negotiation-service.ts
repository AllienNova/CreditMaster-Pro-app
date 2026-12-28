/**
 * Negotiation Service
 *
 * Handles goodwill letters and pay-for-delete negotiations
 * Uses AI to generate personalized negotiation letters
 */

import type { LetterGenerationResponse } from "./types";
import { getAIOrchestrator } from "@/lib/ai-orchestrator";
import type { MailingIdentity } from "./mailing-identity";
import {
  composeGoodwillLetter,
  CUSTOMER_FOR_WORDS,
  OTHER_LATE_PAYMENTS_WORDS,
  type CustomerFor,
  type OtherLatePayments,
} from "./goodwill-letter";
import { findBodyProblem, formatCalendarDate } from "@/lib/letters/letter-parts";

interface NegotiationUserInfo {
  name: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  email?: string;
}

export interface GoodwillLetterRequest {
  /** The user's name and address from their profile; never the email. */
  sender: MailingIdentity;
  creditorName: string;
  /** YYYY-MM-DD */
  latePaymentDate: string;
  /** YYYY-MM-DD, the day the letter is dated */
  letterDate: string;
  reason: string;
  /** The last four digits of the creditor's account number. */
  accountLast4: string;
  /** What happened, in the user's own words. */
  circumstances?: string;
  customerFor?: CustomerFor;
  otherLatePayments?: OtherLatePayments;
}

/**
 * Negotiation Service Class
 */
class NegotiationService {
  /**
   * Write a goodwill letter for a late payment: the model writes the body
   * from what the user told us, and the letter around it is set from their
   * profile (see goodwill-letter.ts). The name, the address and the account
   * number are not sent to the model.
   *
   * The prompt lives in the orchestrator with the model choice and token
   * budget. What stood here until 2026-09 returned the literal string
   * "[AI-generated letter would appear here based on the prompt]", which the
   * goodwill route saved as the user's letter and answered 201 for.
   */
  async generateGoodwillLetter(request: GoodwillLetterRequest): Promise<string> {
    const body = await getAIOrchestrator().generateGoodwillLetterBody({
      creditorName: request.creditorName,
      latePaymentDate: formatCalendarDate(request.latePaymentDate),
      reason: request.reason,
      ...(request.circumstances
        ? { circumstances: request.circumstances }
        : {}),
      ...(request.customerFor
        ? { customerFor: CUSTOMER_FOR_WORDS[request.customerFor] }
        : {}),
      ...(request.otherLatePayments
        ? { otherLatePayments: OTHER_LATE_PAYMENTS_WORDS[request.otherLatePayments] }
        : {}),
    });

    const problem = findBodyProblem(body);
    if (problem) {
      throw new Error(`The generated goodwill letter was not usable: ${problem}`);
    }

    return composeGoodwillLetter({
      sender: request.sender,
      letterDate: request.letterDate,
      creditorName: request.creditorName,
      accountLast4: request.accountLast4,
      body,
    });
  }

  /**
   * Calculate settlement amount (30-50% of balance)
   */
  calculateSettlement(
    currentBalance: number,
    percentage: number = 40,
  ): {
    settlementAmount: number;
    percentage: number;
    savings: number;
  } {
    const settlementAmount = Math.round(currentBalance * (percentage / 100));
    const savings = currentBalance - settlementAmount;

    return {
      settlementAmount,
      percentage,
      savings,
    };
  }

  /**
   * Generate pay-for-delete agreement template
   */
  async generatePayForDeleteAgreement(
    collectionAgency: string,
    accountNumber: string,
    settlementAmount: number,
    userInfo: NegotiationUserInfo,
  ): Promise<string> {
    const agreement = `
PAY-FOR-DELETE AGREEMENT

This Agreement is entered into on ${new Date().toLocaleDateString()} between:

CREDITOR: ${collectionAgency}
DEBTOR: ${userInfo.name}

ACCOUNT INFORMATION:
Account Number: ${accountNumber}
Settlement Amount: $${settlementAmount.toFixed(2)}

TERMS AND CONDITIONS:

1. PAYMENT: Debtor agrees to pay Creditor the sum of $${settlementAmount.toFixed(2)} as full and final settlement of the above-referenced account.

2. DELETION FROM CREDIT REPORTS: Upon receipt of payment, Creditor agrees to:
   a) Request deletion of this account from all three major credit bureaus (Experian, Equifax, and TransUnion)
   b) Provide written confirmation of deletion requests within 10 business days
   c) Not report this account to any credit bureau in the future

3. PAYMENT METHOD: Payment will be made via [certified check/money order] within 5 business days of both parties signing this agreement.

4. FINAL SETTLEMENT: This payment represents full and final settlement of this account. Creditor agrees to:
   a) Not pursue any further collection action
   b) Not sell or transfer this debt
   c) Provide a "paid in full" letter upon receipt of payment

5. NO ADMISSION: This agreement does not constitute an admission of liability by Debtor.

6. BINDING AGREEMENT: This agreement is binding upon both parties and their successors.

CREDITOR SIGNATURE:

_________________________________
${collectionAgency} Representative
Date: _____________

DEBTOR SIGNATURE:

_________________________________
${userInfo.name}
Date: _____________

IMPORTANT: Do not sign or pay until the creditor signs first!
    `.trim();

    return agreement;
  }

  /**
   * Generate debt validation letter (FDCPA-compliant)
   */
  async generateValidationLetter(
    collectionAgency: string,
    accountNumber: string,
    userInfo: NegotiationUserInfo,
  ): Promise<LetterGenerationResponse> {
    const letter = `
${userInfo.name}
${userInfo.address || "[Your Address]"}
${userInfo.city || "[City]"}, ${userInfo.state || "[State]"} ${userInfo.zip || "[ZIP]"}

${new Date().toLocaleDateString()}

${collectionAgency}
[Collection Agency Address]

RE: Account Number ${accountNumber}

Dear Sir or Madam,

This letter is sent pursuant to the Fair Debt Collection Practices Act (FDCPA), 15 USC 1692g.

I am requesting validation of the debt you claim I owe. Under the FDCPA, you are required to provide me with the following information:

1. The amount of the debt
2. The name of the original creditor
3. Proof that you are licensed to collect debts in my state
4. Verification that the debt is within the statute of limitations
5. A copy of the original signed contract or agreement
6. Proof that you own this debt or have been assigned this debt
7. A complete account history showing all charges, payments, and fees

Until you provide this validation, you must:
- Cease all collection activities
- Not report this debt to any credit bureau
- Not contact me except to confirm receipt of this letter or provide the requested validation

Please note that this is NOT a refusal to pay, but a request for validation as allowed under the FDCPA.

Please send all correspondence to the address above. Do not contact me by phone.

Sincerely,

${userInfo.name}

IMPORTANT: Send via certified mail with return receipt requested.
    `.trim();

    const tips = [
      "Send within 30 days of first contact from collector",
      "Send via certified mail with return receipt",
      "Keep copies of everything",
      "Collector must stop collection until they validate",
      "If they can't validate, they must delete from credit reports",
      "This is your legal right under FDCPA",
    ];

    const followUpDate = new Date();
    followUpDate.setDate(followUpDate.getDate() + 30);

    return {
      letter,
      subject: `Debt Validation Request - Account ${accountNumber}`,
      tips,
      followUpDate,
    };
  }

}

// Export singleton instance
export const negotiationService = new NegotiationService();
export default negotiationService;
