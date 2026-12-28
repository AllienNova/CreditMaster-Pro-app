/**
 * Credit builder loans: how they work, and a cost calculator over terms the
 * reader enters. It names no lender and lists no offer, because the app has no
 * live source of loan terms.
 */

import LoanCostCalculator from "@/components/credit-builder/LoanCostCalculator";
import { CheckList } from "@/components/credit/CheckList";
import { PageHeader } from "@/components/credit/ScreenParts";

export const metadata = { title: "Credit builder loans | Fynvita" };

const HOW_IT_WORKS = [
  "The lender usually holds the money while you make payments.",
  "You get the money at the end, minus any interest and fees.",
  "Payments made on time can help your credit. Late payments can hurt it.",
  "The effect on your score depends on the rest of your report.",
];

const QUESTIONS = [
  "Which credit bureaus do you report to?",
  "What is the APR, and what fees are there?",
  "What happens if I miss a payment or stop early?",
  "Will you run a hard credit check?",
];

export default function CreditBuilderLoanPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Credit builder loans"
        back={{ href: "/credit-builder", label: "Credit Builder" }}
      >
        Work out what an offer would cost before you sign.
      </PageHeader>
      <div className="space-y-6">
        <LoanCostCalculator />
        <CheckList title="How these loans work" items={HOW_IT_WORKS} />
        <CheckList title="Ask the lender" items={QUESTIONS} />
      </div>
    </div>
  );
}
