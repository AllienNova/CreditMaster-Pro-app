"use client";

import Link from "next/link";
import {
  StarIcon,
  ShieldCheckIcon,
  ClockIcon,
  UserGroupIcon,
} from "@heroicons/react/24/solid";
import { Icon } from "@/components/ui/Icon";

const features = [
  {
    icon: "sparkles",
    title: "AI-Powered Analysis",
    description:
      "Our AI analyzes your credit reports to find errors and opportunities",
    benefit: "Flags items you may want to dispute",
  },
  {
    icon: "document-text",
    title: "Automated Disputes",
    description: "Generate professional dispute letters with one click",
    benefit: "Letters drafted from your own report",
  },
  {
    icon: "chart-bar",
    title: "Score Tracking",
    description: "Monitor your credit score progress across all bureaus",
    benefit: "See how your score changes over time",
  },
  {
    icon: "target",
    title: "Personalized Plan",
    description: "Get a customized roadmap to reach your credit goals",
    benefit: "Next steps ordered for your situation",
  },
];

const socialProof = [
  // Product facts only. Pre-launch there are no users, ratings or outcome
  // statistics to cite; invented ones are FTC endorsement-rule and CROA
  // (15 U.S.C. 1679b) exposure for a credit-repair product.
  { metric: "$0", label: "To get started" },
  { metric: "~5 min", label: "Setup time" },
  { metric: "Read-only", label: "Bank connections" },
  { metric: "Anytime", label: "Export or delete your data" },
];

export default function OnboardingWelcomePage() {
  return (
    <div className="text-center">
      {/* Welcome Message */}
      <div className="mb-8">
        <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-gradient-to-r from-emerald-500 to-blue-500 flex items-center justify-center shadow-lg">
          <span className="text-4xl"></span>
        </div>
        <h1 className="text-4xl md:text-5xl font-bold text-gray-900 dark:text-white mb-4">
          Welcome to Fynvita!
        </h1>
        <p className="text-xl text-gray-600 dark:text-slate-300 max-w-2xl mx-auto mb-6">
          Set up your account and see where your credit stands.
        </p>

        {/* Social Proof Metrics */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-3xl mx-auto mb-8">
          {socialProof.map((item) => (
            <div
              key={item.label}
              className="bg-white dark:bg-slate-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-slate-700"
            >
              <div className="text-2xl md:text-3xl font-bold text-emerald-600">
                {item.metric}
              </div>
              <div className="text-xs md:text-sm text-gray-600 dark:text-slate-300 mt-1">
                {item.label}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Trust Indicators */}
      <div className="flex flex-wrap justify-center gap-6 mb-12 text-sm text-gray-600 dark:text-slate-300">
        <div className="flex items-center gap-2">
          <ShieldCheckIcon className="w-5 h-5 text-emerald-500" />
          <span>256-bit encryption</span>
        </div>
        <div className="flex items-center gap-2">
          <ClockIcon className="w-5 h-5 text-emerald-500" />
          <span>5-Minute Setup</span>
        </div>
        <div className="flex items-center gap-2">
          <UserGroupIcon className="w-5 h-5 text-emerald-500" />
          <span>Free plan available</span>
        </div>
        <div className="flex items-center gap-2">
          <StarIcon className="w-5 h-5 text-emerald-500" />
          <span>Cancel anytime</span>
        </div>
      </div>

      {/* Features Grid */}
      <div className="grid md:grid-cols-2 gap-6 mb-12">
        {features.map((feature) => (
          <div
            key={feature.title}
            className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-gray-200 dark:border-slate-700 text-left hover:shadow-md transition-shadow"
          >
            <Icon name={feature.icon} className="text-3xl mb-4 inline-block" />
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
              {feature.title}
            </h3>
            <p className="text-gray-600 dark:text-slate-300 mb-3">
              {feature.description}
            </p>
            <p className="text-sm text-emerald-600 font-medium">
              {feature.benefit}
            </p>
          </div>
        ))}
      </div>

      {/* What to Expect */}
      <div className="bg-white dark:bg-slate-800 rounded-xl p-8 mb-12 shadow-sm border border-gray-200 dark:border-slate-700">
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-6">
          Your Journey in 4 Simple Steps
        </h2>
        <div className="grid md:grid-cols-4 gap-6 text-left">
          <div className="relative">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-full bg-emerald-500 text-white flex items-center justify-center text-lg font-bold flex-shrink-0">
                1
              </span>
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-white mb-1">
                  Complete Profile
                </h3>
                <p className="text-sm text-gray-600 dark:text-slate-300">
                  Basic info to verify your identity
                </p>
                <p className="text-xs text-emerald-600 mt-1">~2 minutes</p>
              </div>
            </div>
          </div>
          <div className="relative">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-full bg-emerald-500 text-white flex items-center justify-center text-lg font-bold flex-shrink-0">
                2
              </span>
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-white mb-1">
                  Set Goals
                </h3>
                <p className="text-sm text-gray-600 dark:text-slate-300">
                  Tell us what you want to achieve
                </p>
                <p className="text-xs text-emerald-600 mt-1">~1 minute</p>
              </div>
            </div>
          </div>
          <div className="relative">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-full bg-emerald-500 text-white flex items-center justify-center text-lg font-bold flex-shrink-0">
                3
              </span>
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-white mb-1">
                  Connect Accounts
                </h3>
                <p className="text-sm text-gray-600 dark:text-slate-300">
                  Securely link credit bureaus
                </p>
                <p className="text-xs text-emerald-600 mt-1">~1 minute</p>
              </div>
            </div>
          </div>
          <div className="relative">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-full bg-emerald-500 text-white flex items-center justify-center text-lg font-bold flex-shrink-0">
                4
              </span>
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-white mb-1">
                  Get Your Plan
                </h3>
                <p className="text-sm text-gray-600 dark:text-slate-300">
                  Receive personalized action steps
                </p>
                <p className="text-xs text-emerald-600 mt-1">~30 seconds</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CTA */}
      <div className="flex flex-col items-center gap-4">
        <Link
          href="/onboarding/profile"
          className="px-8 py-4 bg-gradient-to-r from-emerald-500 to-blue-500 text-white text-lg font-semibold rounded-xl hover:shadow-lg hover:scale-105 transition-all"
        >
          Start Your Credit Journey →
        </Link>
        <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-slate-400">
          <ClockIcon className="w-4 h-4" />
          <span>Only 5 minutes • No credit card required</span>
        </div>
        <p className="text-xs text-gray-400 dark:text-slate-500 mt-2">
          Your data is encrypted and secure. We never sell your information.
        </p>
      </div>
    </div>
  );
}
