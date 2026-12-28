import type { Metadata } from "next";
import ProductPage from "@/components/landing/ProductPage";

export const metadata: Metadata = {
  title: "Credit | Fynvita",
  description:
    "Learn to read your credit report and draft dispute letters you review and send yourself.",
};

const tools = [
  {
    title: "Dispute tracking",
    body: "Keep each dispute, its letter and its status in one list.",
  },
  {
    title: "Letter drafts",
    body: "Draft dispute, goodwill and pay-for-delete letters. You check every line, edit it, and mail it yourself.",
  },
  {
    title: "Credit factors",
    body: "Learn what usually helps or hurts a score, such as payment history, utilization and account age.",
  },
  {
    title: "Credit builder plans",
    body: "Work through payment, utilization and account mix habits at your own pace.",
  },
];

const steps = [
  {
    title: "Get your report",
    body: "Download it free from annualcreditreport.com, the site US law sets up for this.",
  },
  {
    title: "Read it closely",
    body: "Look for accounts, balances or late payments that are wrong or not yours.",
  },
  {
    title: "Describe, draft, send",
    body: "Describe the wrong item in your own words, start from a draft letter, make it accurate, and send it to the bureau yourself.",
  },
];

const limits = [
  "Fynvita cannot get your report from a credit bureau, read an uploaded one, or watch it for changes yet. You read your own copy.",
  "Fynvita does not send disputes for you, and is not a credit repair organization.",
  "Nobody can have accurate, current information removed from your report, and results are not guaranteed.",
];

export default function CreditPage() {
  return (
    <ProductPage
      area="Credit"
      headline="Know what is on your credit report, and what to do about it."
      intro="Learn what to look for, find anything that is wrong, and draft the letter to challenge it."
      toolsHeading="Credit tools"
      tools={tools}
      stepsHeading="How it works"
      steps={steps}
      limits={limits}
      closing="Start with the report you already have a right to."
    />
  );
}
