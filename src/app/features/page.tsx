/**
 * Everything the product does today, by area. Credit bureau access, sending
 * disputes and real trades are switched off, so they appear only under
 * "What Fynvita does not do yet".
 */
import Link from "next/link";
import type { Metadata } from "next";
import Header from "@/components/ui/Header";
import Footer from "@/components/ui/Footer";

const TITLE = "Features | Fynvita";
const DESCRIPTION =
  "What you can do in Fynvita: budgets, bills, goals, credit letter drafts, portfolio tracking, paper trading, student loans, tax estimates and an AI coach.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION },
};

interface Area {
  id: string;
  title: string;
  intro: string;
  href: string;
  linkText: string;
  features: { title: string; body: string }[];
}

const areas: Area[] = [
  {
    id: "ai-coach",
    title: "AI coach",
    intro: "Ask a question, get a draft, and decide what to do with it.",
    href: "/ai-tools",
    linkText: "See the AI tools",
    features: [
      {
        title: "Chat",
        body: "Ask about credit, budgeting, debt, investing, loans or taxes in plain language.",
      },
      {
        title: "Letter drafts",
        body: "Draft dispute, goodwill and pay-for-delete letters that you check, edit and send yourself.",
      },
    ],
  },
  {
    id: "financial",
    title: "Money",
    intro: "See what comes in, what goes out and what is left.",
    href: "/financial-hub",
    linkText: "More about money tools",
    features: [
      {
        title: "Budgets",
        body: "Set a limit for each category and see how much is left this month.",
      },
      {
        title: "Bills",
        body: "Keep recurring bills and their due dates in one list.",
      },
      {
        title: "Goals",
        body: "Set an amount and a date, and track what you have put aside.",
      },
      {
        title: "Debt payoff",
        body: "Compare paying the highest rate first with paying the smallest balance first.",
      },
      {
        title: "Bill negotiation",
        body: "Get a script and talking points for a call you make yourself.",
      },
    ],
  },
  {
    id: "credit",
    title: "Credit",
    intro: "Learn to read your own report and act on what you find.",
    href: "/credit",
    linkText: "More about credit tools",
    features: [
      {
        title: "Dispute tracking",
        body: "Keep each dispute, its letter and its status in one list.",
      },
      {
        title: "Credit factors",
        body: "Learn what usually helps or hurts a score, such as payment history and utilization.",
      },
      {
        title: "Credit builder plans",
        body: "Work through payment, utilization and account mix habits at your own pace.",
      },
    ],
  },
  {
    id: "invest",
    title: "Investing",
    intro: "Understand what you own, and practice before you risk money.",
    href: "/invest",
    linkText: "More about investing tools",
    features: [
      {
        title: "Portfolio view",
        body: "Your holdings, how they are spread and how they have changed.",
      },
      {
        title: "Stock research",
        body: "Company figures, technical indicators and news sentiment, with an AI summary.",
      },
      {
        title: "Paper trading and backtests",
        body: "Practice orders with simulated money, or run a strategy against past prices.",
      },
    ],
  },
  {
    id: "tax",
    title: "Taxes",
    intro: "Estimate your federal tax from the figures you enter.",
    href: "/tax",
    linkText: "Open the tax tools",
    features: [
      {
        title: "Tax estimate",
        body: "Enter your income and deductions to see an estimate and your bracket.",
      },
      {
        title: "What-ifs",
        body: "See how a contribution or a gain would change the estimate.",
      },
      {
        title: "Payment dates and documents",
        body: "Check when federal estimated tax is due, and keep your W-2s and 1099s together.",
      },
    ],
  },
  {
    id: "loans",
    title: "Student loans",
    intro: "Compare your options before you talk to your servicer.",
    href: "/loans",
    linkText: "More about student loan tools",
    features: [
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
        body: "Ask how forgiveness and income-driven repayment work, and what to check with your servicer.",
      },
    ],
  },
];

const limits = [
  "It cannot get your report or score from a credit bureau, or watch them for changes.",
  "It does not send disputes. You review each letter and mail it yourself.",
  "It cannot place real trades. Paper trading uses simulated money.",
  "It does not file your taxes, move your money or pay a bill.",
];

const HEADING =
  "text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl dark:text-white";
const BODY = "leading-relaxed text-gray-700 dark:text-slate-300";

function AreaSection({ area }: { area: Area }) {
  return (
    <section
      id={area.id}
      className="scroll-mt-20 border-t border-gray-200 px-6 py-14 dark:border-slate-700"
    >
      <div className="mx-auto grid max-w-[980px] gap-8 md:grid-cols-3">
        <div>
          <h2 className={HEADING}>{area.title}</h2>
          <p className={`mt-3 ${BODY}`}>{area.intro}</p>
          <Link
            href={area.href}
            prefetch={false}
            className="mt-4 inline-block font-medium text-emerald-700 underline dark:text-emerald-400"
          >
            {area.linkText}
          </Link>
        </div>
        <dl className="space-y-6 md:col-span-2">
          {area.features.map((feature) => (
            <div key={feature.title}>
              <dt className="font-semibold text-gray-900 dark:text-white">
                {feature.title}
              </dt>
              <dd className={`mt-1 ${BODY}`}>{feature.body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export default function FeaturesPage() {
  return (
    <div className="min-h-screen bg-white dark:bg-slate-900">
      <Header variant="landing" />
      <main>
        <section className="px-6 pb-16 pt-32">
          <div className="mx-auto max-w-[980px]">
            <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight text-gray-900 sm:text-5xl dark:text-white">
              What you can do in Fynvita
            </h1>
            <p className={`mt-5 max-w-2xl text-lg ${BODY}`}>
              Budgets, credit, investing, taxes and student loans in one place,
              with an AI coach you can ask about any of them.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/auth/signup"
                className="rounded-lg bg-emerald-700 px-6 py-3 font-semibold text-white hover:bg-emerald-800"
              >
                Start free
              </Link>
              <Link
                href="/pricing"
                className="rounded-lg border border-gray-300 px-6 py-3 font-semibold text-gray-900 hover:bg-gray-50 dark:border-slate-600 dark:text-white dark:hover:bg-slate-800"
              >
                See pricing
              </Link>
            </div>
          </div>
        </section>

        {areas.map((area) => (
          <AreaSection key={area.id} area={area} />
        ))}

        <section className="bg-gray-50 px-6 py-16 dark:bg-slate-800/50">
          <div className="mx-auto max-w-[980px]">
            <h2 className={HEADING}>What Fynvita does not do yet</h2>
            <ul
              className={`mt-6 max-w-2xl list-disc space-y-3 pl-5 ${BODY}`}
            >
              {limits.map((limit) => (
                <li key={limit}>{limit}</li>
              ))}
            </ul>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
