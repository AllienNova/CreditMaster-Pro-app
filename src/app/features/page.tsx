import Link from "next/link";
import type { Metadata } from "next";
import Header from "@/components/ui/Header";
import Footer from "@/components/ui/Footer";

export const metadata: Metadata = {
  title: "Features - Fynvita | Complete Financial Wellness Platform",
  description:
    "Explore Fynvita's comprehensive suite: an AI financial coach, AI-powered credit health, financial wellness, investment intelligence, tax optimization, and student loan management.",
  openGraph: {
    title: "Features - Fynvita",
    description:
      "Every tool you need for complete financial vitality — credit health, budgeting, investing, taxes, loans, and AI coaching.",
  },
};

const featureSections = [
  {
    id: "ai-coach",
    title: "AI Coach & Tools",
    subtitle: "Ask. Draft. Decide.",
    description:
      "Ask questions about your money, get a draft to work from, and approve every step yourself.",
    href: "/ai-tools",
    accentBg: "bg-emerald-700",
    features: [
      {
        title: "AI Chat",
        desc: "Ask about credit, budgeting, debt, investing, loans or taxes in plain language.",
      },
      {
        title: "Financial Coach",
        desc: "An action plan that looks at your credit, cash flow and goals together.",
      },
      {
        title: "Dispute Letter Drafts",
        desc: "FCRA-based letters you check, edit and send yourself.",
      },
      {
        title: "Loan Strategy",
        desc: "Compare income-driven repayment and forgiveness options for student loans.",
      },
    ],
  },
  {
    id: "credit",
    title: "Credit Health",
    subtitle: "Monitor. Repair. Optimize.",
    description:
      "AI-powered credit management across all three bureaus. Monitoring, AI-drafted dispute letters you send yourself, and strategic score building.",
    href: "/credit",
    accentBg: "bg-emerald-700",
    features: [
      {
        title: "Credit Monitoring",
        desc: "Track your scores and reports from Experian, Equifax and TransUnion in one place.",
      },
      {
        title: "AI Dispute Letters",
        desc: "FCRA-based dispute, goodwill and pay-for-delete letters you review and mail yourself. Results vary.",
      },
      {
        title: "Score Simulator",
        desc: "See the impact of financial decisions on your score before you act.",
      },
      {
        title: "Credit Building Plans",
        desc: "Personalized roadmaps to systematically build your credit profile.",
      },
      {
        title: "Negative Item Detection",
        desc: "Flags items on your report that may be inaccurate and worth disputing.",
      },
      {
        title: "Credit Factor Analysis",
        desc: "Understand exactly what's helping and hurting your score.",
      },
    ],
  },
  {
    id: "financial",
    title: "Financial Wellness",
    subtitle: "Budget. Save. Thrive.",
    description:
      "Complete financial wellness with intelligent budgeting, savings goals, debt management, and cash flow forecasting.",
    href: "/financial-hub",
    accentBg: "bg-blue-700",
    features: [
      {
        title: "Smart Budgets",
        desc: "AI learns your spending patterns and creates budgets that adapt to real life.",
      },
      {
        title: "Debt Strategies",
        desc: "Avalanche or snowball — optimized payoff plans personalized for your balances.",
      },
      {
        title: "Savings Goals",
        desc: "Set goals, track progress and get suggestions on what to set aside.",
      },
      {
        title: "Cash Flow Forecasting",
        desc: "Predict income and expenses to plan ahead with confidence.",
      },
      {
        title: "Bill Negotiation",
        desc: "AI-written scripts and talking points to negotiate recurring bills yourself.",
      },
      {
        title: "Spending Insights",
        desc: "Anomaly detection, category breakdowns, and trends over time.",
      },
    ],
  },
  {
    id: "invest",
    title: "Investment Intelligence",
    subtitle: "Analyze. Grow. Prosper.",
    description:
      "Investment tools powered by AI: portfolio analytics, risk assessment, research, live trading through a connected brokerage, and a paper-trading lab.",
    href: "/invest",
    accentBg: "bg-blue-700",
    features: [
      {
        title: "Portfolio Analytics",
        desc: "Deep insights into your holdings, allocation, and performance metrics.",
      },
      {
        title: "Risk Assessment",
        desc: "Understand your exposure across sectors, geographies, and asset classes.",
      },
      {
        title: "AI Market Intelligence",
        desc: "AI research summaries and sentiment on the stocks you follow.",
      },
      {
        title: "Paper Trading",
        desc: "Practice strategies and backtest them with simulated money.",
      },
      {
        title: "Watchlists & Alerts",
        desc: "Follow stocks and get notified about the moves that matter to you.",
      },
      {
        title: "Live Trading & Fractional Shares",
        desc: "Connect a brokerage account and trade stocks — including fractional shares — from one dashboard.",
      },
    ],
  },
  {
    id: "tax",
    title: "Tax Optimization",
    subtitle: "Plan. Save. Prosper.",
    description:
      "AI-powered tax planning tools: bracket optimization, retirement account planning, tax-loss harvesting, and scenario modeling.",
    href: "/features#tax",
    accentBg: "bg-slate-800",
    features: [
      {
        title: "Tax Bracket Optimizer",
        desc: "Analyze effective tax rates across income sources and filing statuses.",
      },
      {
        title: "Retirement Maximizer",
        desc: "401(k), IRA, and HSA contribution planning for tax-advantaged growth.",
      },
      {
        title: "Tax-Loss Harvesting",
        desc: "Identify losses that may offset capital gains before year-end.",
      },
      {
        title: "Scenario Modeler",
        desc: "What-if analysis for major financial decisions and their tax impact.",
      },
      {
        title: "Deduction Tracker",
        desc: "Log deductible expenses by category and compare them with the standard deduction.",
      },
      {
        title: "Quarterly Estimates",
        desc: "Estimated tax worksheets to help you prepare ahead of deadlines.",
      },
    ],
  },
  {
    id: "loans",
    title: "Student Loans",
    subtitle: "Navigate. Optimize. Plan.",
    description:
      "Smart strategies for federal and private student loan management: repayment comparison, PSLF tracking, and refinancing analysis.",
    href: "/loans",
    accentBg: "bg-emerald-700",
    features: [
      {
        title: "PSLF Tracker",
        desc: "Track qualifying payment counts toward Public Service Loan Forgiveness.",
      },
      {
        title: "IDR Optimizer",
        desc: "Compare income-driven repayment plans side by side.",
      },
      {
        title: "Forgiveness Calculator",
        desc: "Model potential timelines under federal forgiveness programs.",
      },
      {
        title: "Refinance vs. Federal Benefits",
        desc: "Understand what federal protections you give up before refinancing.",
      },
      {
        title: "Repayment Simulator",
        desc: "Model different payment strategies and their long-term impact.",
      },
      {
        title: "Federal Programs Guide",
        desc: "Stay current on federal aid and recertification rules.",
      },
    ],
  },
];

const platformFeatures = [
  {
    title: "Leading AI Models",
    desc: "Each task routes to a suitable model such as Claude, GPT, Gemini or DeepSeek.",
  },
  {
    title: "Security & Privacy",
    desc: "Encryption in transit and at rest, GDPR and CCPA data rights, and read-only bank connections.",
  },
  {
    title: "Automatic Sync",
    desc: "Plaid-powered bank connections that keep transactions up to date.",
  },
  {
    title: "iOS & Android Apps",
    desc: "Mobile apps with Face ID unlock, document storage, and the AI coach.",
  },
  {
    title: "Smart Notifications",
    desc: "Proactive alerts for credit changes, budget overruns, and bill reminders.",
  },
  {
    title: "Rewards & Challenges",
    desc: "Badges, points, money challenges and leaderboards to keep habits consistent.",
  },
  {
    title: "Credit Builder Toolkit",
    desc: "Goodwill and pay-for-delete drafts, utilization plans, and credit freeze guides.",
  },
  {
    title: "Marketplace & Experts",
    desc: "Compare consolidation loans, secured cards, and professionals. Partner offers are labelled.",
  },
  {
    title: "Document Vault",
    desc: "Keep credit reports, dispute responses, receipts, and tax forms in one secure place.",
  },
];

export default function FeaturesPage() {
  return (
    <div className="min-h-screen bg-white dark:bg-slate-900">
      <Header variant="landing" />

      {/* Hero */}
      <section className="pt-28 pb-16 px-6">
        <div className="max-w-[980px] mx-auto text-center">
          <div className="inline-flex items-center gap-2 bg-gray-100 dark:bg-slate-800 px-4 py-2 rounded-full text-sm font-semibold text-emerald-700 dark:text-emerald-400 mb-6 border border-gray-200 dark:border-slate-700">
            <span>Everything You Need</span>
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-gray-900 dark:text-white tracking-tight leading-[1.08]">
            One platform for{" "}
            <span className="text-emerald-700 dark:text-emerald-400">
              complete financial health
            </span>
          </h1>
          <p className="mt-6 text-base sm:text-md text-gray-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Credit monitoring, financial wellness, investment intelligence, tax
            planning, and student loan management — with an AI coach across
            all of it.
          </p>
          <div className="mt-10 flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/auth/signup"
              className="inline-flex items-center justify-center px-8 py-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-base font-semibold transition-colors"
            >
              Get Started Free
            </Link>
            <Link
              href="/pricing"
              className="inline-flex items-center justify-center px-8 py-4 rounded-lg bg-white dark:bg-slate-800 text-gray-800 dark:text-slate-200 text-base font-semibold hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors border border-gray-300 dark:border-slate-700"
            >
              View Pricing
            </Link>
          </div>
        </div>
      </section>

      {/* Feature Sections */}
      {featureSections.map((section, index) => (
        <section
          key={section.id}
          id={section.id}
          className={`py-20 px-6 ${index % 2 === 0 ? "bg-gray-50 dark:bg-slate-800/30" : "bg-white dark:bg-slate-900"}`}
        >
          <div className="max-w-[980px] mx-auto">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between mb-12">
              <div>
                <p className="text-sm font-semibold uppercase tracking-widest text-emerald-700 dark:text-emerald-400 mb-2">
                  {section.subtitle}
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tracking-tight">
                  {section.title}
                </h2>
                <p className="mt-3 text-base text-gray-600 dark:text-slate-300 max-w-xl">
                  {section.description}
                </p>
              </div>
              <Link
                href={section.href}
                prefetch={false}
                className="mt-6 md:mt-0 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 transition-colors shrink-0"
              >
                Explore {section.title}
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 5l7 7-7 7"
                  />
                </svg>
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {section.features.map((feature) => (
                <div
                  key={feature.title}
                  className="p-6 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 hover:shadow-md transition-shadow"
                >
                  <div
                    className={`w-8 h-8 rounded-lg ${section.accentBg} flex items-center justify-center mb-4`}
                  >
                    <svg
                      className="w-4 h-4 text-white"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path
                        fillRule="evenodd"
                        d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </div>
                  <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                    {feature.title}
                  </h3>
                  <p className="mt-1 text-sm text-gray-600 dark:text-slate-300 leading-relaxed">
                    {feature.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      ))}

      {/* Platform Features */}
      <section className="py-20 px-6 bg-gray-50 dark:bg-slate-800/50">
        <div className="max-w-[980px] mx-auto">
          <div className="text-center mb-12">
            <p className="text-sm font-semibold uppercase tracking-widest text-blue-700 dark:text-blue-400 mb-2">
              Built for Everyone
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tracking-tight">
              Platform Capabilities
            </h2>
            <p className="mt-3 text-base text-gray-600 dark:text-slate-300 max-w-xl mx-auto">
              Reliable infrastructure powering every workflow across web and
              mobile.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {platformFeatures.map((feature) => (
              <div
                key={feature.title}
                className="p-6 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700"
              >
                <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm text-gray-600 dark:text-slate-300 leading-relaxed">
                  {feature.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 px-6 bg-white dark:bg-slate-900">
        <div className="max-w-[980px] mx-auto text-center">
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tracking-tight">
            Ready to take control of your{" "}
            <span className="text-emerald-700 dark:text-emerald-400">
              financial future
            </span>
            ?
          </h2>
          <p className="mt-4 text-base sm:text-md text-gray-600 dark:text-slate-300 max-w-xl mx-auto">
            Start free, upgrade anytime. No credit card required.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/auth/signup"
              className="inline-flex items-center justify-center px-8 py-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-base font-semibold transition-colors"
            >
              Get Started Free
            </Link>
            <Link
              href="/pricing"
              className="inline-flex items-center justify-center px-8 py-4 rounded-lg bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 text-base font-semibold hover:bg-emerald-50 dark:hover:bg-slate-700 transition-colors border-2 border-emerald-700 dark:border-emerald-400"
            >
              Compare Plans
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
