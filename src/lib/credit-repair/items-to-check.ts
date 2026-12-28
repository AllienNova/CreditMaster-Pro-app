/**
 * The negative items on a user's own reports, and what to compare on each.
 *
 * These are questions, not advice to dispute. Whether an item is wrong is
 * something only the user can know, so nothing here says it is, or predicts
 * how a dispute would end.
 */

import type { CreditReportItem } from "./ai-dispute-analyzer";
import { describeItem } from "./credit-account-items";

export interface ItemToCheck {
  id: string;
  description: string;
  bureau: CreditReportItem["bureau"];
  questions: string[];
}

const LATE_PAYMENT = /30|60|90|120/;

/**
 * 15 U.S.C. 1681c(a) counts seven years from when the borrower first fell
 * behind. That date is not stored, so it is asked rather than inferred.
 */
const TOO_OLD_QUESTION =
  "Did you first fall behind more than seven years ago? Most negative items have to come off by then.";

export function questionsFor(item: CreditReportItem): string[] {
  const questions = [
    "Is this account yours?",
    "Is the status right?",
    "Are the dates right?",
  ];
  if (item.balance !== undefined) questions.push("Is the balance right?");
  if (item.paymentHistory && LATE_PAYMENT.test(item.paymentHistory)) {
    questions.push("Were the payments marked late really late?");
  }
  if (item.type === "collection") {
    questions.push("If you paid it, does the report show it as paid?");
  }
  return [...questions, TOO_OLD_QUESTION];
}

export function itemsToCheck(items: readonly CreditReportItem[]): ItemToCheck[] {
  return items
    .filter((item) => item.isNegative)
    .map((item) => ({
      id: item.id,
      description: describeItem(item),
      bureau: item.bureau,
      questions: questionsFor(item),
    }))
    .sort((a, b) => a.description.localeCompare(b.description));
}
