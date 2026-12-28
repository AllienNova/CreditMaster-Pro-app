export const FAQ_TOPICS = [
  { id: "general", label: "General" },
  { id: "disputes", label: "Disputes" },
  { id: "billing", label: "Billing" },
  { id: "account", label: "Account" },
] as const;

export interface Faq {
  category: (typeof FAQ_TOPICS)[number]["id"];
  question: string;
  answer: string;
}

export const FAQS: readonly Faq[] = [
  {
    category: "general",
    question: "What is Fynvita?",
    answer:
      "Fynvita keeps budgeting, credit education, investing, student loans and taxes in one app with an AI coach. It is a self-service tool, not a credit repair organization or an investment adviser.",
  },
  {
    category: "general",
    question: "How does disputing work in Fynvita?",
    answer:
      "You get your reports, free at annualcreditreport.com, and look for anything wrong or not yours. Describe the item in Fynvita to get a draft letter, check and edit it, and send it to the bureau yourself. Then track the reply in Disputes. Fynvita cannot get reports from the bureaus yet.",
  },
  {
    category: "general",
    question: "How long does it take to see results?",
    answer:
      "Credit bureaus generally have 30 days (sometimes 45) to investigate a dispute. Outcomes vary: accurate, current information can't be removed, and we can't promise any change to your score.",
  },
  {
    category: "disputes",
    question: "How do I file a dispute?",
    answer:
      "Open Disputes, start a new one and describe the item you think is wrong. You get a draft letter to review and edit. Print it and mail it to the credit bureau yourself. Fynvita does not send it for you.",
  },
  {
    category: "disputes",
    question: "What types of items can be disputed?",
    answer:
      "You can dispute anything on your report that is inaccurate or incomplete, such as an account that is not yours or a payment wrongly marked late. Accurate, current information cannot be removed.",
  },
  {
    category: "disputes",
    question: "How many disputes can I file at once?",
    answer:
      "There is no set number. Dispute each item you believe is wrong, say why, and include copies of anything that supports you. A bureau can decline to investigate a dispute it reasonably decides is frivolous.",
  },
  {
    category: "billing",
    question: "What plans do you offer?",
    answer:
      "Plans differ in monthly AI credits. Free is $0 with 500 credits, Standard is $29.99 a month with 5,000, and Pro is $99.99 a month with 15,000. Family Duo, Family and Family Plus have larger allowances, but you cannot add family members yet. See the Pricing page for details.",
  },
  {
    category: "billing",
    question: "Can I cancel my subscription anytime?",
    answer:
      "Yes. Cancel from Billing. You keep access until the end of your current billing period.",
  },
  {
    category: "billing",
    question: "Do you offer refunds?",
    answer:
      "You can cancel anytime from Billing and keep access until the end of your billing period. See our Terms of Service for the full refund policy.",
  },
  {
    category: "account",
    question: "Is my personal information secure?",
    answer:
      "Your data is encrypted in transit and at rest, and bank connections are read-only. You can export or delete your data from Settings, under Privacy.",
  },
  {
    category: "account",
    question: "Can I connect my credit bureaus?",
    answer:
      "Not yet. Fynvita cannot get scores or reports from Experian, Equifax or TransUnion. You can link bank accounts from Settings, under Connected accounts.",
  },
  {
    category: "account",
    question: "Can I use Fynvita on mobile?",
    answer:
      "The web app works in the browser on a phone, tablet or computer.",
  },
];

/** Every word of the query must appear in the question or the answer. */
export function searchFaqs(query: string): readonly Faq[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return FAQS.filter((faq) => {
    const text = `${faq.question} ${faq.answer}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
