"use client";

import { useState } from "react";

const faqCategories = [
  { id: "general", label: "General" },
  { id: "disputes", label: "Disputes" },
  { id: "billing", label: "Billing" },
  { id: "account", label: "Account" },
];

const faqs = [
  {
    category: "general",
    question: "What is Fynvita?",
    answer:
      "Fynvita brings your credit, budget, investments, student loans and taxes into one app with an AI coach. It helps you spot possible errors on your credit report and draft dispute letters, manage your money, and research investments. Fynvita is a self-service tool — not a credit repair organization or an investment adviser.",
  },
  {
    category: "general",
    question: "How does disputing work in Fynvita?",
    answer:
      "Fynvita reads your reports from Experian, Equifax and TransUnion, flags items that may be inaccurate or outdated, and drafts dispute letters for you. You review each letter and send it yourself, then track responses in the app.",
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
      "Simply navigate to the Disputes section, select the negative item you want to dispute, and our AI will generate a professional dispute letter. You can review, edit, and send it directly to the credit bureau.",
  },
  {
    category: "disputes",
    question: "What types of items can be disputed?",
    answer:
      "You can dispute late payments, collections, charge-offs, bankruptcies, inquiries, and any inaccurate information on your credit report. Our AI helps you identify which items may be inaccurate.",
  },
  {
    category: "disputes",
    question: "How many disputes can I file at once?",
    answer:
      "We recommend filing 3-5 disputes per bureau at a time for optimal results. Filing too many at once may result in bureaus dismissing them as frivolous.",
  },
  {
    category: "billing",
    question: "What plans do you offer?",
    answer:
      "Every plan includes every tool; plans differ in monthly AI credits. Free ($0, 500 credits), Standard ($29.99/month, 5,000 credits), Pro ($99.99/month, 15,000 credits), and Family Duo, Family and Family Plus for 2, 3 or 5 members. See the Pricing page for details.",
  },
  {
    category: "billing",
    question: "Can I cancel my subscription anytime?",
    answer:
      "Yes, you can cancel your subscription at any time from your account settings. Your access will continue until the end of your current billing period.",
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
      "Yes. Your data is encrypted in transit and at rest, sensitive personal information is encrypted at the application level, and bank connections are read-only through Plaid. You can export or delete your data anytime.",
  },
  {
    category: "account",
    question: "How do I connect my credit bureaus?",
    answer:
      "Go to Settings > Connected Accounts and follow the prompts to connect Experian, Equifax and TransUnion. You'll need to verify your identity to access your reports.",
  },
  {
    category: "account",
    question: "Can I use Fynvita on mobile?",
    answer:
      "Yes. Download the Fynvita app for iOS or Android, or use the web app on any phone, tablet or computer.",
  },
];

export default function FAQPage() {
  const [activeCategory, setActiveCategory] = useState("general");
  const [openQuestion, setOpenQuestion] = useState<number | null>(null);

  const filteredFaqs = faqs.filter((faq) => faq.category === activeCategory);

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
        Frequently Asked Questions
      </h1>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2 mb-8">
        {faqCategories.map((cat) => (
          <button
            key={cat.id}
            onClick={() => {
              setActiveCategory(cat.id);
              setOpenQuestion(null);
            }}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
              activeCategory === cat.id
                ? "bg-emerald-500 text-white"
                : "bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 border border-gray-200 dark:border-slate-700 hover:border-emerald-300"
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* FAQ Accordion */}
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
        <div className="divide-y divide-gray-100 dark:divide-slate-700">
          {filteredFaqs.map((faq, i) => (
            <div key={i}>
              <button
                onClick={() => setOpenQuestion(openQuestion === i ? null : i)}
                className="w-full px-6 py-4 text-left flex items-center justify-between hover:bg-gray-50 dark:hover:bg-slate-700 dark:bg-slate-900 transition"
              >
                <span className="font-medium text-gray-900 dark:text-white">
                  {faq.question}
                </span>
                <span
                  className={`text-gray-400 dark:text-slate-500 transition-transform ${openQuestion === i ? "rotate-180" : ""}`}
                >
                  ▼
                </span>
              </button>
              {openQuestion === i && (
                <div className="px-6 pb-4">
                  <p className="text-gray-600 dark:text-slate-300">
                    {faq.answer}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Still Need Help */}
      <div className="mt-8 bg-emerald-50 rounded-xl p-6 text-center">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
          Still have questions?
        </h2>
        <p className="text-gray-600 dark:text-slate-300 mb-4">
          Our support team is here to help you 24/7
        </p>
        <a
          href="/help/contact"
          className="inline-block px-6 py-2 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 transition"
        >
          Contact Support
        </a>
      </div>
    </div>
  );
}
