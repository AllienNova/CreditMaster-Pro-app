"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import Header from "@/components/ui/Header";
import Footer from "@/components/ui/Footer";
import {
  pricingTiers,
  addOns,
  comparisonFeatures,
  COMING_SOON_PLANS,
  PLAN_NOTES,
} from "@/lib/pricing";
import { CREDIT_COSTS } from "@/lib/credits/credit-costs";

const TOOLS_ON_EVERY_PLAN = [
  {
    title: "Credit and AI coach",
    items: [
      "AI chat",
      "Dispute, goodwill and pay-for-delete letter drafts",
      "Dispute tracking",
      "Credit builder plans",
    ],
  },
  {
    title: "Money",
    items: [
      "Read-only bank linking",
      "Budgets, bills, goals and cash flow",
      "Debt payoff plans",
      "Bill negotiation scripts",
    ],
  },
  {
    title: "Investing, loans and tax",
    items: [
      "Portfolio view and watchlist",
      "Paper trading and backtests",
      "Student loan tools",
      "Tax estimates, payment dates and documents",
    ],
  },
];

const QUESTIONS = [
  {
    q: "What are AI credits?",
    a: `AI features use credits. A coach message uses ${CREDIT_COSTS.chat_message} and a dispute letter ${CREDIT_COSTS.dispute_letter_single}. Your plan's credits reset every month, and you can top up with a credit pack.`,
  },
  {
    q: "Can Fynvita get my credit report or score?",
    a: "Not yet. Fynvita cannot pull a report or score from a credit bureau on any plan. You can get your reports free at annualcreditreport.com.",
  },
  {
    q: "Do you dispute items for me?",
    a: "No. Fynvita is a self-service tool, not a credit repair organization. It helps you draft letters that you review and send yourself. Results vary, and accurate, current information cannot be removed from your report.",
  },
  {
    q: "Is there a free trial?",
    a: "There is a Free plan with 500 AI credits a month, so you can try the tools before paying. Paid plans are billed when you subscribe and can be cancelled anytime.",
  },
  {
    q: "Can I switch plans later?",
    a: "Yes. You can change or cancel your plan from Billing. If you cancel, you keep access until the end of the billing period.",
  },
  {
    q: "Is my financial data secure?",
    a: "Your data is encrypted in transit and at rest, and bank connections are read-only. We do not sell your personal information. You can export or delete your data from Settings.",
  },
  {
    q: "How do Family plans work?",
    a: "Family Duo is priced for 2 people, Family for 3 and Family Plus for 5. Adding members is not available yet, so today these plans give one account a larger credit allowance.",
  },
];

export default function PricingPage() {
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">(
    "annual",
  );
  const [showComparison, setShowComparison] = useState(false);

  return (
    <div className="min-h-screen bg-white dark:bg-slate-900">
      <Header />
      <main>

      {/* Hero Section */}
      <section className="pt-32 pb-12">
        <div className="max-w-[1200px] mx-auto px-6 text-center">
          <div className="inline-flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 px-5 py-2 rounded-full text-sm font-semibold mb-8 border border-emerald-200 dark:border-emerald-800">
            <span>Simple, Transparent Pricing</span>
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-gray-900 dark:text-white tracking-tight leading-[1.06] mb-6">
            Invest in your{" "}
            <span className="text-emerald-700 dark:text-emerald-400">
              financial vitality.
            </span>
          </h1>
          <p className="text-base sm:text-md text-gray-700 dark:text-slate-300 max-w-3xl mx-auto leading-relaxed mb-4">
            Credit, money, investing, student loans and taxes in one place,
            with an AI coach across all of it.
          </p>
          <p className="text-base text-emerald-700 dark:text-emerald-400 font-semibold mb-8">
            Start free, upgrade when you&apos;re ready. Every plan includes every
            tool. Plans differ in monthly AI credits.
          </p>

          {/* Billing Toggle */}
          <div className="flex items-center justify-center gap-4 mb-4">
            <button
              type="button"
              aria-pressed={billingCycle === "monthly"}
              onClick={() => setBillingCycle("monthly")}
              className={`px-6 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                billingCycle === "monthly"
                  ? "bg-gray-900 text-white"
                  : "bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 border border-gray-300 dark:border-slate-600"
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              aria-pressed={billingCycle === "annual"}
              onClick={() => setBillingCycle("annual")}
              className={`px-6 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                billingCycle === "annual"
                  ? "bg-emerald-700 text-white"
                  : "bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 border border-gray-300 dark:border-slate-600"
              }`}
            >
              Annual
              <span className="ml-2 text-xs bg-emerald-900/40 px-2 py-0.5 rounded-full">
                Save up to 18%
              </span>
            </button>
          </div>
          <p className="text-sm text-gray-600 dark:text-slate-400">
            Start free. Upgrade or cancel anytime.
          </p>
        </div>
      </section>

      {/* Pricing Cards */}
      <section className="py-12" aria-labelledby="plans">
        <div className="max-w-[1440px] mx-auto px-6">
          <h2
            id="plans"
            className="mb-6 text-xl font-bold text-gray-900 sm:text-2xl dark:text-white"
          >
            Plans
          </h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {pricingTiers.map((tier) => {
              const displayPrice =
                billingCycle === "monthly"
                  ? tier.priceNumber
                  : Math.round((tier.annualPrice / 12) * 100) / 100;
              const isPopular = tier.popular;
              const isFree = tier.id === "free";

              return (
                <div
                  key={tier.id}
                  className={`relative rounded-xl p-6 flex flex-col min-w-0 ${
                    isPopular
                      ? "on-dark bg-gray-900 text-white shadow-xl ring-2 ring-emerald-500"
                      : "bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-sm"
                  }`}
                >
                  {tier.badge && (
                    <div className="mb-3">
                      <span
                        className={`inline-block px-3 py-1 rounded-full text-xs font-bold ${
                          isPopular
                            ? "bg-emerald-700 text-white"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {tier.badge}
                      </span>
                    </div>
                  )}

                  <div className="mb-5">
                    <h3
                      className={`text-lg font-bold mb-1 ${isPopular ? "text-white" : "text-gray-900 dark:text-white"}`}
                    >
                      {tier.name}
                    </h3>
                    <p
                      className={`text-sm ${isPopular ? "text-gray-200" : "text-gray-600 dark:text-slate-300"}`}
                    >
                      {tier.description}
                    </p>
                  </div>

                  <div className="mb-6">
                    <div className="flex items-baseline mb-1 min-w-0">
                      {isFree ? (
                        <span
                          className={`text-2xl font-bold tracking-tight tabular-nums ${isPopular ? "text-white" : "text-gray-900 dark:text-white"}`}
                        >
                          $0
                        </span>
                      ) : (
                        <>
                          <span
                            className={`text-2xl font-bold tracking-tight tabular-nums ${isPopular ? "text-white" : "text-gray-900 dark:text-white"}`}
                          >
                            $
                            {billingCycle === "monthly"
                              ? tier.price
                              : displayPrice.toFixed(0)}
                          </span>
                          <span
                            className={`text-sm ml-1 ${isPopular ? "text-gray-300" : "text-gray-600 dark:text-slate-300"}`}
                          >
                            /mo
                          </span>
                        </>
                      )}
                    </div>
                    {!isFree && billingCycle === "annual" && (
                      <p
                        className={`text-xs ${isPopular ? "text-emerald-300" : "text-emerald-700 dark:text-emerald-400"}`}
                      >
                        ${tier.annualPrice.toFixed(0)} billed annually (save $
                        {(tier.priceNumber * 12 - tier.annualPrice).toFixed(0)})
                      </p>
                    )}
                    <div
                      className={`mt-2 text-sm font-bold ${isPopular ? "text-emerald-300" : "text-emerald-700 dark:text-emerald-400"}`}
                    >
                      {tier.creditsPerMonth.toLocaleString()} credits/mo
                    </div>
                  </div>

                  <ul className="space-y-3 mb-8 flex-grow">
                    {tier.features.slice(0, 8).map((feature, idx) => (
                      <li key={idx} className="flex items-start">
                        <svg
                          className={`w-4 h-4 mr-2 mt-0.5 flex-shrink-0 ${isPopular ? "text-emerald-400" : "text-emerald-700 dark:text-emerald-400"}`}
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path
                            fillRule="evenodd"
                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                            clipRule="evenodd"
                          />
                        </svg>
                        <span
                          className={`text-sm ${isPopular ? "text-gray-200" : "text-gray-700 dark:text-slate-300"}`}
                        >
                          {feature}
                        </span>
                      </li>
                    ))}
                    {tier.features.length > 8 && (
                      <li
                        className={`text-sm ${isPopular ? "text-gray-300" : "text-gray-600 dark:text-slate-300"} pl-6`}
                      >
                        +{tier.features.length - 8} more features
                      </li>
                    )}
                  </ul>

                  <Link
                    href={
                      isFree || COMING_SOON_PLANS.has(tier.id)
                        ? "/auth/signup"
                        : "/auth/signup?plan=" + tier.id
                    }
                    className={`block w-full py-3 px-4 rounded-lg font-semibold text-sm text-center transition-colors ${
                      isPopular
                        ? "bg-white text-gray-900 hover:bg-gray-100"
                        : isFree
                          ? "bg-gray-100 text-gray-900 dark:text-white hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600"
                          : "bg-emerald-700 text-white hover:bg-emerald-800"
                    }`}
                  >
                    {tier.cta}
                  </Link>
                </div>
              );
            })}
          </div>

          <div className="mt-10 max-w-3xl mx-auto grid gap-2 text-sm text-gray-700 dark:text-slate-300">
            <p>{PLAN_NOTES.credits}</p>
            <p>
              Not available on any plan yet: credit bureau scores and reports,
              dark-web monitoring, live brokerage trading and adding family
              members. Please do not choose a paid plan for these.
            </p>
            <p>
              Paid plans are billed when you subscribe; cancel anytime and keep
              access until the end of the billing period.
            </p>
          </div>
        </div>
      </section>

      {/* Tools on every plan */}
      <section className="on-dark bg-gray-900 py-16 text-white">
        <div className="mx-auto max-w-[1100px] px-6">
          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            Tools on every plan
          </h2>
          <p className="mt-2 max-w-2xl text-slate-300">
            Plans differ in monthly AI credits, not in tools.
          </p>
          <div className="mt-8 grid gap-8 md:grid-cols-3">
            {TOOLS_ON_EVERY_PLAN.map((group) => (
              <div key={group.title}>
                <h3 className="text-lg font-semibold text-white">
                  {group.title}
                </h3>
                <ul className="mt-3 space-y-2 text-sm text-slate-200">
                  {group.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Add-ons Section */}
      <section className="py-20 bg-white dark:bg-slate-900">
        <div className="max-w-[1200px] mx-auto px-6">
          <div className="text-center mb-12">
            <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tracking-tight mb-4">
              Add-ons and credit packs.
            </h2>
            <p className="text-base sm:text-md text-gray-600 dark:text-slate-300">
              Need more AI credits? Add a monthly bundle or buy a one-time pack.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {addOns.map((addon) => (
              <div
                key={addon.id}
                className="bg-gray-50 dark:bg-slate-800 rounded-xl p-6 border border-gray-200 dark:border-slate-700"
              >
                <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">
                  {addon.name}
                </h3>
                <p className="text-gray-600 dark:text-slate-300 text-sm mb-4">
                  {addon.description}
                </p>
                <div className="flex items-center justify-between">
                  <span className="text-lg font-bold text-gray-900 dark:text-white">
                    ${addon.price}
                    <span className="text-sm font-normal text-gray-600 dark:text-slate-300">
                      {addon.oneTime ? " once" : "/mo"}
                    </span>
                  </span>
                  <span className="text-xs text-gray-600 dark:text-slate-300">
                    All plans
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Detailed Feature Comparison */}
      <section className="py-20 bg-gray-50 dark:bg-slate-800">
        <div className="max-w-[1200px] mx-auto px-6">
          <div className="text-center mb-12">
            <button
              type="button"
              aria-expanded={showComparison}
              onClick={() => setShowComparison(!showComparison)}
              className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-semibold hover:text-emerald-800 dark:hover:text-emerald-300 transition-colors"
            >
              {showComparison ? "Hide" : "Show"} detailed feature comparison
              <svg
                className={`w-5 h-5 transition-transform ${showComparison ? "rotate-180" : ""}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>
          </div>

          {showComparison && (
            <div
              className="overflow-x-auto"
              role="region"
              aria-label="Plan comparison"
              tabIndex={0}
            >
              <table className="w-full bg-white dark:bg-slate-900 rounded-xl overflow-hidden shadow-sm border border-gray-200 dark:border-slate-700">
                <thead>
                  <tr className="bg-gray-100 dark:bg-slate-800">
                    <th scope="col" className="text-left py-4 px-6 font-medium text-gray-700 dark:text-slate-300 text-sm">
                      Feature
                    </th>
                    <th scope="col" className="text-center py-4 px-4 font-bold text-gray-900 dark:text-white">
                      Free
                    </th>
                    <th scope="col" className="text-center py-4 px-4 font-bold text-gray-900 dark:text-white">
                      Standard
                    </th>
                    <th scope="col" className="text-center py-4 px-4 font-bold text-emerald-700 dark:text-emerald-400">
                      Pro
                    </th>
                    <th scope="col" className="text-center py-4 px-4 font-bold text-gray-900 dark:text-white">
                      Family Duo
                    </th>
                    <th scope="col" className="text-center py-4 px-4 font-bold text-gray-900 dark:text-white">
                      Family
                    </th>
                    <th scope="col" className="text-center py-4 px-4 font-bold text-gray-900 dark:text-white">
                      Family Plus
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {comparisonFeatures.map((category, catIdx) => (
                    <Fragment key={`cat-${catIdx}`}>
                      <tr className="bg-gray-50 dark:bg-slate-800/60">
                        <td
                          colSpan={7}
                          className="py-3 px-6 font-bold text-gray-900 dark:text-white"
                        >
                          {category.category}
                        </td>
                      </tr>
                      {category.features.map((feature, featIdx) => (
                        <tr
                          key={`feat-${catIdx}-${featIdx}`}
                          className="border-b border-gray-100 dark:border-slate-700"
                        >
                          <td className="py-3 px-6 text-sm text-gray-700 dark:text-slate-200">
                            {feature.name}
                          </td>
                          <td className="py-3 px-4 text-center text-sm">
                            <FeatureValue value={feature.free} />
                          </td>
                          <td className="py-3 px-4 text-center text-sm">
                            <FeatureValue value={feature.standard} />
                          </td>
                          <td className="py-3 px-4 text-center text-sm bg-emerald-50/50 dark:bg-emerald-950/20">
                            <FeatureValue value={feature.pro} />
                          </td>
                          <td className="py-3 px-4 text-center text-sm">
                            <FeatureValue value={feature.familyDuo} />
                          </td>
                          <td className="py-3 px-4 text-center text-sm">
                            <FeatureValue value={feature.family} />
                          </td>
                          <td className="py-3 px-4 text-center text-sm">
                            <FeatureValue value={feature.familyPlus} />
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* FAQ Section */}
      <section className="py-20 dark:bg-slate-900">
        <div className="max-w-[800px] mx-auto px-6">
          <div className="text-center mb-12">
            <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tracking-tight mb-4">
              Common questions
            </h2>
          </div>

          <div className="space-y-6">
{QUESTIONS.map((faq, idx) => (
              <div
                key={idx}
                className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-gray-200 dark:border-slate-700"
              >
                <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-3">
                  {faq.q}
                </h3>
                <p className="text-gray-600 dark:text-slate-300 leading-relaxed">
                  {faq.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-24 bg-slate-900 text-white">
        <div className="max-w-[800px] mx-auto px-6 text-center">
          <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-white tracking-tight mb-6">
            Ready for complete financial vitality?
          </h2>
          <p className="text-base sm:text-md text-slate-300 mb-8">
            Start free and see where your money and credit stand in minutes.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/auth/signup"
              className="inline-block bg-emerald-700 hover:bg-emerald-800 text-white px-8 py-4 rounded-lg font-semibold transition-colors"
            >
              Start Free
            </Link>
            <Link
              href="/features"
              className="inline-block bg-white text-gray-900 px-8 py-4 rounded-lg font-semibold hover:bg-gray-100 transition-colors"
            >
              See all features
            </Link>
          </div>
        </div>
      </section>

      </main>
      <Footer />
    </div>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      className={`w-5 h-5 mx-auto ${className}`}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M5 13l4 4L19 7"
      />
    </svg>
  );
}

function XIcon({ className }: { className?: string }) {
  return (
    <svg
      className={`w-5 h-5 mx-auto ${className}`}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M6 18L18 6M6 6l12 12"
      />
    </svg>
  );
}

function FeatureValue({ value }: { value: boolean | string }) {
  if (value === true) {
    return (
      <CheckIcon className="text-emerald-700 dark:text-emerald-400" />
    );
  }
  if (value === false) {
    return <XIcon className="text-gray-500 dark:text-slate-400" />;
  }
  return <span className="text-gray-700 dark:text-slate-200">{value}</span>;
}

