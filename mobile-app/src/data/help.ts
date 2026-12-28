/**
 * Help content. The FAQ matches the web page (src/app/help/faqs.ts); change
 * both together. Guide facts come from the official pages listed in `sources`.
 */

export const SUPPORT_EMAIL = "support@fynvita.com";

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
      "Yes. You can use this app, or open the web app in the browser on a phone, tablet or computer.",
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

export interface Guide {
  id: string;
  title: string;
  summary: string;
  sections: readonly { heading: string; points: readonly string[] }[];
  sources: readonly { name: string; url: string }[];
}

export const GUIDES: readonly Guide[] = [
  {
    id: "credit-scores",
    title: "What affects a credit score",
    summary: "What a score is, what goes into it and habits that can help",
    sections: [
      {
        heading: "What a score is",
        points: [
          "A credit score is a prediction of how likely you are to pay a loan back on time, based on your credit reports.",
          "You do not have just one. Scores differ by scoring model, by the bureau the data came from and by the day.",
        ],
      },
      {
        heading: "What can go into it",
        points: [
          "Your history of paying bills on time",
          "How much unpaid debt you have now",
          "The number and type of loan accounts you have, and how long they have been open",
          "How much of your available credit you are using",
          "New applications for credit",
          "Any debt sent to collection, a foreclosure or a bankruptcy, and how long ago it was",
        ],
      },
      {
        heading: "Habits that can help",
        points: [
          "Pay on time, every time.",
          "Stay well below your credit limits. Many experts advise using no more than 30 percent of your total limit.",
          "You do not need to carry a balance. Paying a card in full each month avoids interest.",
          "Apply only for credit you need.",
          "Check your reports and dispute anything wrong.",
        ],
      },
      {
        heading: "What nobody can promise",
        points: [
          "No one can tell you how many points a change will add. The effect depends on the rest of your report and the model used.",
        ],
      },
    ],
    sources: [
      {
        name: "Consumer Financial Protection Bureau: What is a credit score?",
        url: "https://www.consumerfinance.gov/ask-cfpb/what-is-a-credit-score-en-315/",
      },
      {
        name: "Consumer Financial Protection Bureau: How do I get and keep a good credit score?",
        url: "https://www.consumerfinance.gov/ask-cfpb/how-do-i-get-and-keep-a-good-credit-score-en-318/",
      },
    ],
  },
  {
    id: "dispute-errors",
    title: "How to dispute an error",
    summary: "Find a mistake on your credit report and ask for a correction",
    sections: [
      {
        heading: "1. Get your reports",
        points: [
          "You can get a free report from each bureau every week at AnnualCreditReport.com, the only site authorized by federal law for free reports.",
          "Look for accounts that are not yours, wrong balances, payments wrongly marked late and old items that should be gone.",
        ],
      },
      {
        heading: "2. Write to the bureau",
        points: [
          "Include your contact details and the report confirmation number, if you have one.",
          "Name each mistake and its account number, and explain why it is wrong.",
          "Ask for it to be removed or corrected.",
          "Add a copy of the report with the mistake marked, and copies of documents that support you. Keep the originals.",
          "Fynvita can draft the letter. You check it and send it yourself.",
        ],
      },
      {
        heading: "3. Write to the company that reported it",
        points: [
          "You can also dispute the mistake with the lender or collector that gave the bureau the information.",
          "If you mail a letter, certified mail with a return receipt shows that it arrived.",
        ],
      },
      {
        heading: "4. Wait for the answer",
        points: [
          "A bureau generally has 30 days to investigate. It can take up to 15 more days if you send relevant information during that time.",
          "It must send you the results in writing within 5 business days of finishing.",
          "If you disagree with the result, you can ask to add a short statement to your file or complain to the Consumer Financial Protection Bureau.",
        ],
      },
      {
        heading: "What cannot be removed",
        points: [
          "Accurate, current information stays. Most negative items can be reported for 7 years, and bankruptcies for up to 10.",
        ],
      },
    ],
    sources: [
      {
        name: "Consumer Financial Protection Bureau: How do I dispute an error on my credit report?",
        url: "https://www.consumerfinance.gov/ask-cfpb/how-do-i-dispute-an-error-on-my-credit-report-en-314/",
      },
      {
        name: "Federal Trade Commission: Free credit reports",
        url: "https://consumer.ftc.gov/articles/free-credit-reports",
      },
      {
        name: "Fair Credit Reporting Act, dispute timing (15 U.S.C. 1681i)",
        url: "https://www.law.cornell.edu/uscode/text/15/1681i",
      },
      {
        name: "Fair Credit Reporting Act, reporting limits (15 U.S.C. 1681c)",
        url: "https://www.law.cornell.edu/uscode/text/15/1681c",
      },
    ],
  },
];
