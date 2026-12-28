/**
 * Secured cards: how they work, and a check over terms the reader enters. It
 * names no card, because the app has no live source of card terms.
 */

import SecuredCardCalculator from "@/components/credit-builder/SecuredCardCalculator";
import { CheckList } from "@/components/credit/CheckList";
import { PageHeader } from "@/components/credit/ScreenParts";

export const metadata = { title: "Secured cards | Fynvita" };

const HOW_IT_WORKS = [
  "You pay a refundable deposit, and it often sets your credit limit.",
  "You still get a bill. The deposit does not pay it for you.",
  "Paying on time and keeping the balance low can help your credit.",
  "Missed payments can hurt your credit and may cost you the deposit.",
];

const QUESTIONS = [
  "Which credit bureaus do you report to?",
  "When and how do I get my deposit back?",
  "Can the card become a regular card later?",
  "What are the APR, the annual fee and any other fees?",
];

export default function SecuredCardPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Secured cards"
        back={{ href: "/credit-builder", label: "Credit Builder" }}
      >
        See what a card would need up front, and how much of the limit you
        would use.
      </PageHeader>
      <div className="space-y-6">
        <SecuredCardCalculator />
        <CheckList title="How secured cards work" items={HOW_IT_WORKS} />
        <CheckList title="Ask the card issuer" items={QUESTIONS} />
      </div>
    </div>
  );
}
