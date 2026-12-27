/**
 * Fynvita Landing Page
 *
 * Positioning: one place for credit, money, investing, student loans and taxes:
 * - Three-bureau credit monitoring, AI dispute letters, credit-building tools
 * - Budgeting, bills, goals and cash flow
 * - Portfolio tracking, research, live and paper trading
 * - Student loans and tax tools
 * - AI coach
 */

import Link from "next/link";
import type { Metadata } from "next";
import Header from "@/components/ui/Header";
import Footer from "@/components/ui/Footer";
import WhatIfConsole from "@/components/landing/WhatIfConsole";
import AreaExplorer from "@/components/landing/AreaExplorer";
import YearWithFynvita from "@/components/landing/YearWithFynvita";
import StartWithYourQuestion from "@/components/landing/StartWithYourQuestion";
import CompetitorComparison from "@/components/landing/CompetitorComparison";
import PricingSection from "@/components/landing/PricingSection";
import { FadeIn, ScrollReveal } from "@/components/ui/animations";
import {
  LaptopFrame,
  PhoneFrame,
  LaptopScreenMockup,
  MobileScreenMockup,
} from "@/components/ui/DeviceMockup";

export const metadata: Metadata = {
  title:
    "Fynvita — Credit, Money, Investing, Student Loans & Taxes with an AI Coach",
  description:
    "Monitor your credit from all three bureaus, draft dispute letters, budget, invest and trade, plan student loans and taxes — with an AI coach across all of it.",
  openGraph: {
    title: "Fynvita - Your Financial Vitality",
    description:
      "Credit, money, investing, student loans and taxes in one app, with an AI coach across all of it.",
    type: "website",
    url: "https://fynvita.com",
    images: [{ url: "/og-image.png", width: 1200, height: 630 }],
  },
};

const APP_STORE_LINKS = [
  {
    label: "Download on the App Store",
    href: process.env.NEXT_PUBLIC_APP_STORE_URL,
  },
  {
    label: "Get it on Google Play",
    href: process.env.NEXT_PUBLIC_PLAY_STORE_URL,
  },
];

const hasStoreLinks = APP_STORE_LINKS.some((s) => Boolean(s.href));

const moreInApp = [
  {
    title: "Family plans",
    desc: "Invite up to five people. Everyone gets a private dashboard; you share the goals you choose and see a family view.",
  },
  {
    title: "Document vault",
    desc: "Keep statements, tax forms and letters together, and add them from your phone.",
  },
  {
    title: "Marketplace & experts",
    desc: "Compare consolidation loans, secured cards, insurance and services, and find attorneys or credit counsellors. Partner offers are labelled.",
  },
  {
    title: "Rewards & challenges",
    desc: "Money challenges, quests and badges for the habits that matter, with your progress over the year.",
  },
];

const approachPillars = [
  {
    title: "Holistic Integration",
    body: "Credit, budgeting, investing, student loans and taxes share one account and one data model, so a payoff plan accounts for utilization and taxes.",
    points: [
      "Single dashboard for your complete picture",
      "Cross-domain cash flow & credit insights",
      "Unified data model across web and mobile",
    ],
  },
  {
    title: "Security & Privacy",
    body: "Encryption in transit and at rest, read-only bank connections via Plaid, and your GDPR and CCPA rights to export or delete your data.",
    points: [
      "Encrypted in transit & at rest",
      "Multi-factor authentication & biometrics",
      "Export or delete your data anytime",
    ],
  },
  {
    title: "AI That Shows Its Work",
    body: "Fynvita sends each task to a model suited to it and grounds answers in your accounts.",
    points: [
      "Debt, budget and tax calculators",
      "Score, payoff and tax simulators",
      "Every draft waits for your approval",
    ],
  },
  {
    title: "Honest By Design",
    body: "We don't promise score jumps or returns. Fynvita is a self-service tool, not a credit repair organization or investment adviser.",
    points: [
      "Free plan, no card required",
      "No success fees on money you save",
      "Sample scenarios clearly labelled",
    ],
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white dark:bg-slate-900 transition-colors duration-200">
      <Header variant="landing" showAuth={true} />

      {/* Hero */}
      <section className="relative pt-28 pb-20 px-6 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-white via-emerald-50/30 to-blue-50/20 dark:from-gray-950 dark:via-emerald-950/10 dark:to-blue-950/10" />

        <div className="relative max-w-7xl mx-auto">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <div className="text-center lg:text-left">
              <div className="inline-flex items-center gap-2 bg-gray-100 dark:bg-slate-800 text-gray-800 dark:text-slate-200 px-4 py-2 rounded-full text-sm font-semibold mb-6 border border-gray-200 dark:border-slate-700">
                <span>Credit · Money · Investing · Loans · Taxes</span>
              </div>
              <FadeIn>
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-gray-900 dark:text-white tracking-tight leading-[1.06] mb-6">
                  One App That
                  <br />
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Unifies Your Financial Life.
                  </span>
                </h1>
              </FadeIn>
              <FadeIn delay={0.1}>
                <p className="mt-4 text-base sm:text-md text-gray-700 dark:text-slate-300 max-w-xl mx-auto lg:mx-0 leading-relaxed">
                  Credit, budgeting, debt, investing, student loans and taxes in
                  one app, with an AI coach that sees how each decision affects the rest.
                </p>
              </FadeIn>
              <FadeIn delay={0.2}>
                <div className="mt-8 flex flex-col sm:flex-row gap-4 justify-center lg:justify-start">
                  <Link
                    href="/auth/signup"
                    className="inline-flex items-center justify-center px-8 py-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-base font-semibold transition-colors shadow-sm"
                  >
                    Start Free
                  </Link>
                  <Link
                    href="#features"
                    className="inline-flex items-center justify-center px-8 py-4 rounded-lg bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-gray-800 dark:text-slate-200 text-base font-semibold hover:border-emerald-700 hover:text-emerald-700 dark:hover:border-emerald-400 dark:hover:text-emerald-400 transition-colors"
                  >
                    See What&apos;s Inside
                  </Link>
                </div>
                <p className="mt-4 text-sm text-gray-600 dark:text-slate-400">
                  Free plan · no credit card required · read-only bank links
                </p>
              </FadeIn>
            </div>

            <FadeIn delay={0.15}>
              <WhatIfConsole />
            </FadeIn>
          </div>

          {/* Trust Indicators */}
          <div className="mt-16 grid grid-cols-2 lg:grid-cols-4 gap-6 text-sm border-t border-gray-200 dark:border-slate-800 pt-10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-900/40 flex items-center justify-center shrink-0">
                <svg
                  className="w-5 h-5 text-emerald-700 dark:text-emerald-400"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path d="M13 7H7v6h6V7z" />
                  <path
                    fillRule="evenodd"
                    d="M7 2a1 1 0 012 0v1h2V2a1 1 0 112 0v1h2a2 2 0 012 2v2h1a1 1 0 110 2h-1v2h1a1 1 0 110 2h-1v2a2 2 0 01-2 2h-2v1a1 1 0 11-2 0v-1H9v1a1 1 0 11-2 0v-1H5a2 2 0 01-2-2v-2H2a1 1 0 110-2h1V9H2a1 1 0 010-2h1V5a2 2 0 012-2h2V2zM5 5h10v10H5V5z"
                    clipRule="evenodd"
                  />
                </svg>
              </div>
              <div>
                <p className="font-bold text-gray-900 dark:text-white">
                  Read-only bank links
                </p>
                <p className="text-xs text-gray-600 dark:text-slate-400">
                  Through Plaid; we never move your money
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center shrink-0">
                <svg
                  className="w-5 h-5 text-blue-700 dark:text-blue-400"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path
                    fillRule="evenodd"
                    d="M2.166 4.999A11.954 11.954 0 0010 1.944 11.954 11.954 0 0017.834 5c.11.65.166 1.32.166 2.001 0 5.225-3.34 9.67-8 11.317C5.34 16.67 2 12.225 2 7c0-.682.057-1.35.166-2.001zm11.541 3.708a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                    clipRule="evenodd"
                  />
                </svg>
              </div>
              <div>
                <p className="font-bold text-gray-900 dark:text-white">
                  Encrypted security
                </p>
                <p className="text-xs text-gray-600 dark:text-slate-400">
                  Encrypted in transit &amp; at rest
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-900/40 flex items-center justify-center shrink-0">
                <svg
                  className="w-5 h-5 text-emerald-700 dark:text-emerald-400"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path d="M9 6a3 3 0 11-6 0 3 3 0 016 0zM17 6a3 3 0 11-6 0 3 3 0 016 0zM12.93 17c.046-.327.07-.66.07-1a6.97 6.97 0 00-1.5-4.33A5 5 0 0119 16v1h-6.07zM6 11a5 5 0 015 5v1H1v-1a5 5 0 015-5z" />
                </svg>
              </div>
              <div>
                <p className="font-bold text-gray-900 dark:text-white">
                  Free plan
                </p>
                <p className="text-xs text-gray-600 dark:text-slate-400">
                  No credit card required
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center shrink-0">
                <svg
                  className="w-5 h-5 text-amber-700 dark:text-amber-400"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                </svg>
              </div>
              <div>
                <p className="font-bold text-gray-900 dark:text-white">
                  You stay in control
                </p>
                <p className="text-xs text-gray-600 dark:text-slate-400">
                  Export or delete your data anytime
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Start from the problem */}
      <section className="py-20 px-6 bg-white dark:bg-slate-900">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-wrap items-end justify-between gap-6 mb-10">
            <h2 className="max-w-2xl text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
              Start with what&apos;s on your mind.
            </h2>
            <p className="max-w-md text-base text-gray-600 dark:text-slate-300">
              Each path shows the parts of Fynvita the coach brings together to
              answer it.
            </p>
          </div>
          <StartWithYourQuestion />
        </div>
      </section>

      {/* Product Showcase */}
      <section className="py-24 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 text-center">
          <ScrollReveal>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-gray-900 dark:text-white mb-4">
              Built for every screen you use.
            </h2>
            <p className="text-base sm:text-md text-gray-600 dark:text-slate-300 mb-14 max-w-2xl mx-auto">
              Access your complete financial picture from web, iOS, or Android.
            </p>
          </ScrollReveal>

          <div className="relative max-w-[900px] mx-auto">
            <LaptopFrame>
              <LaptopScreenMockup />
            </LaptopFrame>
          </div>
        </div>
      </section>

      {/* Area Explorer */}
      <section
        id="features"
        className="scroll-mt-20 py-24 px-6 bg-gray-50 dark:bg-slate-800/40"
      >
        <div className="max-w-6xl mx-auto">
          <div className="max-w-3xl mb-14">
            <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              What&apos;s inside
            </p>
            <h2 className="mt-3 text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
              Seven parts of your money. One coach that sees how they connect.
            </h2>
            <p className="mt-4 text-base sm:text-md text-gray-600 dark:text-slate-300 leading-relaxed">
              Pick an area to see the tools inside it and what it affects. A
              payoff plan knows your utilization; a tax estimate knows your
              trades.
            </p>
          </div>
          <AreaExplorer />
        </div>
      </section>

      {/* Competitor Consolidation Matrix */}
      <section className="py-24 px-6 bg-white dark:bg-slate-900">
        <div className="max-w-6xl mx-auto">
          <div className="max-w-3xl mb-10">
            <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Why one workspace
            </p>
            <h2 className="mt-2 text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
              Replace fragmented single-purpose apps.
            </h2>
            <p className="mt-3 text-base text-gray-600 dark:text-slate-300">
              Point apps isolate credit, budgets, and trading. Fynvita connects
              them under one subscription.
            </p>
          </div>
          <CompetitorComparison />
        </div>
      </section>

      {/* A year with Fynvita */}
      <section className="py-24 px-6 bg-gray-50 dark:bg-slate-800/60">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-wrap items-end justify-between gap-6 mb-12">
            <h2 className="max-w-2xl text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
              A year with Fynvita.
            </h2>
            <p className="max-w-md text-base text-gray-600 dark:text-slate-300">
              It shows up when something needs a decision, with the numbers
              already worked out.
            </p>
          </div>
          <YearWithFynvita />
        </div>
      </section>

      {/* How it works */}
      <section className="py-24 px-6 bg-white dark:bg-slate-900">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white tracking-tight mb-12">
            Set up in minutes. You approve everything.
          </h2>
          <ol className="grid gap-10 md:grid-cols-3">
            {[
              {
                t: "Connect",
                d: "Link banks and cards read-only through Plaid, and pull your Experian, Equifax and TransUnion reports with your permission.",
              },
              {
                t: "Ask or explore",
                d: "Ask the coach, or open any area. Answers name the accounts and numbers they used.",
              },
              {
                t: "Decide",
                d: "Plans, dispute letters and trades stay drafts until you approve them. Fynvita never moves money on its own.",
              },
            ].map((step, i) => (
              <li
                key={step.t}
                className="border-t-2 border-gray-900 pt-6 dark:border-white"
              >
                <span className="text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  Step {i + 1}
                </span>
                <h3 className="mt-2 text-lg font-bold text-gray-900 dark:text-white">
                  {step.t}
                </h3>
                <p className="mt-3 text-base leading-relaxed text-gray-600 dark:text-slate-300">
                  {step.d}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* AI Technology Section */}
      <section className="py-24 px-6 bg-slate-900 text-white">
        <div className="max-w-[1200px] mx-auto">
          <div className="text-center mb-14">
            <div className="inline-flex items-center bg-white/10 text-white px-4 py-2 rounded-full text-sm font-semibold mb-6 border border-white/20">
              <span>How the AI works</span>
            </div>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-white mb-5 tracking-tight">
              The right model{" "}
              <span className="text-emerald-400">for each job.</span>
            </h2>
            <p className="text-base sm:text-md text-slate-200 max-w-3xl mx-auto leading-relaxed">
              Dispute letters, budgeting and coaching each go to a suitable model
              from providers such as Anthropic, OpenAI, Google and DeepSeek,
              grounded in your accounts.
            </p>
          </div>

          <figure className="mx-auto mb-14 max-w-3xl rounded-2xl border border-white/15 bg-white/5 p-6 sm:p-8">
            <figcaption className="mb-6 flex justify-between text-sm text-slate-300">
              <span className="font-semibold text-white">Fynvita coach</span>
              <span>Sample conversation</span>
            </figcaption>
            <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-white px-5 py-3 text-base text-gray-900">
              Can I afford to put an extra $500 a month on my car loan?
            </p>
            <div className="mt-4 max-w-[92%] rounded-2xl rounded-bl-md bg-emerald-900/70 px-5 py-4 text-base leading-relaxed text-white">
              <p>
                <strong>Yes, with one trade-off.</strong> After rent and bills
                you keep about $1,120 a month. An extra $500 pays the loan off
                in 19 months instead of 31 and saves about $1,040 in interest.
              </p>
              <p className="mt-3">
                It leaves $620 a month, under your $900 emergency target for
                about four months. Want me to draft that as a plan you can
                review?
              </p>
              <p className="mt-3 text-sm text-emerald-100">
                Based on: Checking ••4417 · Auto loan ••0932 · your Emergency
                fund goal
              </p>
            </div>
          </figure>

          <div className="grid md:grid-cols-3 gap-6">
            <div className="bg-white/5 rounded-xl p-6 border border-white/10">
              <h3 className="text-lg font-bold text-white mb-2">
                Scenario Analysis
              </h3>
              <p className="text-slate-300 text-sm leading-relaxed">
                Simulate a credit-score change, a payoff plan or a tax decision
                before you make it. Estimates, not guarantees.
              </p>
            </div>
            <div className="bg-white/5 rounded-xl p-6 border border-white/10">
              <h3 className="text-lg font-bold text-white mb-2">
                Shows Its Working
              </h3>
              <p className="text-slate-300 text-sm leading-relaxed">
                Every answer names the accounts and numbers it used, so you can
                check it yourself on web and mobile.
              </p>
            </div>
            <div className="bg-white/5 rounded-xl p-6 border border-white/10">
              <h3 className="text-lg font-bold text-white mb-2">
                Waits for You
              </h3>
              <p className="text-slate-300 text-sm leading-relaxed">
                Letters, plans and changes stay drafts until you have read them
                and approved them.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Mobile App Section */}
      <section className="py-24 px-6 bg-white dark:bg-slate-900">
        <div className="max-w-[980px] mx-auto">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div>
              <div className="inline-flex items-center bg-gray-100 dark:bg-slate-800 text-gray-800 dark:text-slate-200 px-4 py-1.5 rounded-full text-sm font-medium mb-4 border border-gray-200 dark:border-slate-700">
                <span>Mobile App</span>
              </div>
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
                Fynvita in{" "}
                <span className="text-emerald-700 dark:text-emerald-400">
                  your pocket.
                </span>
              </h2>
              <p className="mt-4 text-base sm:text-md text-gray-600 dark:text-slate-300">
                iOS and Android apps with your unified dashboard, Face ID
                unlock, your documents and the AI coach.
              </p>

              <div className="mt-8 flex flex-wrap gap-4">
                {hasStoreLinks ? (
                  APP_STORE_LINKS.map((store) =>
                    store.href ? (
                      <a
                        key={store.label}
                        href={store.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-gray-900 dark:bg-slate-700 px-5 py-3 text-sm font-semibold text-white hover:bg-gray-800"
                      >
                        {store.label}
                      </a>
                    ) : null,
                  )
                ) : (
                  <Link
                    href="/auth/signup?source=mobile"
                    className="inline-flex items-center gap-2 rounded-xl bg-gray-900 dark:bg-slate-700 px-5 py-3 text-sm font-semibold text-white hover:bg-gray-800 transition-colors"
                  >
                    Join iOS &amp; Android early access
                  </Link>
                )}
              </div>
            </div>

            <div className="flex justify-center">
              <PhoneFrame className="w-64">
                <MobileScreenMockup />
              </PhoneFrame>
            </div>
          </div>
        </div>
      </section>

      {/* Architectural Pillars (replaces pastel gradient grid) */}
      <section className="py-24 px-6 bg-gray-50 dark:bg-slate-800/40">
        <div className="max-w-[1200px] mx-auto">
          <div className="text-center mb-16">
            <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-3">
              Our approach
            </p>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white tracking-tight mb-4">
              Why it&apos;s built this way.
            </h2>
            <p className="text-base sm:text-md text-gray-600 dark:text-slate-300 max-w-3xl mx-auto">
              Your credit, cash flow, debts, investments, loans and taxes affect
              each other. Fynvita keeps them in one place so advice can, too.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {approachPillars.map((pillar) => (
              <div
                key={pillar.title}
                className="rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8"
              >
                <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-3">
                  {pillar.title}
                </h3>
                <p className="text-gray-600 dark:text-slate-300 leading-relaxed mb-5 text-base">
                  {pillar.body}
                </p>
                <ul className="space-y-2 text-sm text-gray-700 dark:text-slate-300">
                  {pillar.points.map((pt) => (
                    <li key={pt} className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full bg-emerald-700 dark:bg-emerald-400"
                      />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Beyond the seven areas */}
      <section id="more" className="py-24 px-6 bg-white dark:bg-slate-900">
        <div className="max-w-[1200px] mx-auto">
          <div className="text-center mb-14">
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white tracking-tight mb-4">
              And beyond the seven areas.
            </h2>
            <p className="text-base sm:text-md text-gray-600 dark:text-slate-300 max-w-3xl mx-auto">
              Included on every plan. Family plans add members.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {moreInApp.map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 p-6"
              >
                <h3 className="text-base font-bold text-gray-900 dark:text-white mb-2">
                  {item.title}
                </h3>
                <p className="text-sm text-gray-600 dark:text-slate-300 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section
        id="pricing"
        className="py-24 px-6 bg-gray-50 dark:bg-slate-800/50"
      >
        <div className="max-w-[980px] mx-auto">
          <div className="text-center mb-12">
            <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-3">
              Pricing
            </p>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
              Invest in your{" "}
              <span className="text-emerald-700 dark:text-emerald-400">
                financial vitality.
              </span>
            </h2>
            <p className="mt-4 text-base sm:text-md text-gray-600 dark:text-slate-300">
              Start free with every tool. Paid plans add more monthly AI
              credits.
            </p>
          </div>

          <PricingSection />
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-24 px-6 bg-white dark:bg-slate-900">
        <div className="max-w-[980px] mx-auto text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-4">
            Your Financial Vitality Awaits
          </p>
          <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
            Ready to achieve{" "}
            <span className="text-emerald-700 dark:text-emerald-400">
              complete financial health?
            </span>
          </h2>
          <p className="mt-4 text-base sm:text-md text-gray-600 dark:text-slate-300 max-w-xl mx-auto">
            Start free and see your credit, money and goals in one place.
          </p>
          <div className="mt-10 flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/auth/signup"
              className="inline-flex items-center justify-center px-8 py-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-base font-semibold transition-colors"
            >
              Start Your Journey
            </Link>
            <Link
              href="/pricing"
              className="inline-flex items-center justify-center px-8 py-4 rounded-lg bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 text-base font-semibold hover:bg-emerald-50 dark:hover:bg-slate-700 transition-colors border-2 border-emerald-700 dark:border-emerald-400"
            >
              View Pricing
            </Link>
          </div>
        </div>
      </section>

      {/* Plain-language disclosures */}
      <section className="px-6 pb-12 bg-white dark:bg-slate-900">
        <div className="max-w-[1100px] mx-auto text-xs leading-relaxed text-gray-600 dark:text-slate-400 space-y-2">
          <p>
            Fynvita is a self-service software tool. It is not a credit repair
            organization, law firm, bank, broker-dealer or registered investment
            adviser. You decide what to dispute and you send your own letters;
            accurate, current information cannot be removed from a credit report,
            and results vary.
          </p>
          <p>
            Investing involves risk, including loss of principal. Brokerage
            services are provided by our brokerage partners, not by Fynvita.
            Paper trading uses simulated money and does not reflect real results.
            AI-generated content is general information, not financial, tax,
            legal or investment advice, and can be wrong. Screens and numbers
            shown on this site are illustrative.
          </p>
        </div>
      </section>

      <Footer />
    </div>
  );
}
