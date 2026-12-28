import type { Metadata } from "next";
import ProductPage from "@/components/landing/ProductPage";

export const metadata: Metadata = {
  title: "Student loans | Fynvita",
  description:
    "See your student loans together and compare repayment and forgiveness options before you talk to your servicer.",
};

const tools = [
  {
    title: "Loan overview",
    body: "Balances, rates and servicers for the loans in your account, side by side.",
  },
  {
    title: "Repayment options",
    body: "Compare ways to repay a loan, with the trade-offs of each explained.",
  },
  {
    title: "Forgiveness questions",
    body: "Ask how Public Service Loan Forgiveness and income-driven repayment work, and what to check with your servicer.",
  },
  {
    title: "Servicer disputes",
    body: "Draft a letter about a student loan error that you review and send yourself.",
  },
];

const steps = [
  {
    title: "Bring your loans in",
    body: "Link your loan servicer if it is supported.",
  },
  {
    title: "Compare options",
    body: "See what a different plan or payment could mean over time.",
  },
  {
    title: "Confirm and apply",
    body: "Check the current rules at studentaid.gov, then apply there or with your servicer.",
  },
];

const limits = [
  "Fynvita cannot enroll you in a repayment plan, make a payment or decide whether you qualify.",
  "Federal plans and forgiveness rules change. The current rules are at studentaid.gov.",
  "Refinancing a federal loan with a private lender gives up federal protections.",
];

export default function LoansPage() {
  return (
    <ProductPage
      area="Student loans"
      headline="Make sense of your student loans."
      intro="See what you owe, compare ways to repay it, and go to your servicer knowing what to ask."
      toolsHeading="Student loan tools"
      tools={tools}
      stepsHeading="How it works"
      steps={steps}
      limits={limits}
      closing="Start by seeing every loan in one place."
    />
  );
}
