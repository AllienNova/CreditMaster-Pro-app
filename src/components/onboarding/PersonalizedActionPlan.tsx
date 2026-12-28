"use client";

import Link from "next/link";
import {
  CheckCircleIcon,
  ClockIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";

interface ActionStep {
  title: string;
  description: string;
  timeframe: string;
  /** The score factor the step works on. Never a point estimate: nothing here measures one. */
  affects: string;
  priority: "high" | "medium" | "low";
  /** The page where the step can be done. */
  href?: string;
}

interface PersonalizedActionPlanProps {
  selectedGoals: string[];
  currentScore: string;
  targetScore: string;
  timeframe: string;
}

const goalActionPlans: Record<string, ActionStep[]> = {
  buy_home: [
    {
      title: "Dispute Negative Items",
      description:
        "Dispute errors and outdated items. Accurate items can't be removed",
      timeframe: "30-45 days",
      affects: "payment history",
      priority: "high",
    },
    {
      title: "Lower Credit Utilization",
      description: "Pay down credit card balances to below 30% of limits",
      timeframe: "Immediate",
      affects: "utilization",
      priority: "high",
    },
    {
      title: "Become Authorized User",
      description:
        "Get added to a family member's old, well-maintained account",
      timeframe: "30 days",
      affects: "length of history",
      priority: "medium",
    },
  ],
  buy_car: [
    {
      title: "Pay Down High Balances",
      description: "Focus on cards with highest utilization first",
      timeframe: "Immediate",
      affects: "utilization",
      priority: "high",
    },
    {
      title: "Dispute Collections",
      description: "Challenge collection accounts that are inaccurate or unverifiable",
      timeframe: "30-60 days",
      affects: "payment history",
      priority: "high",
    },
  ],
  credit_cards: [
    {
      title: "Improve Payment History",
      description: "Set up autopay to ensure on-time payments",
      timeframe: "Ongoing",
      affects: "payment history",
      priority: "high",
    },
    {
      title: "Request Credit Limit Increases",
      description: "Ask for higher limits to lower utilization ratio",
      timeframe: "When you're ready",
      affects: "utilization",
      priority: "medium",
    },
  ],
  lower_rates: [
    {
      title: "Dispute Late Payments",
      description: "Dispute late marks that are wrong, or ask the lender for a goodwill removal",
      timeframe: "30-45 days",
      affects: "payment history",
      priority: "high",
    },
    {
      title: "Consolidate Debt",
      description: "Consider a balance transfer to lower interest",
      timeframe: "Immediate",
      affects: "interest costs",
      priority: "high",
    },
  ],
  remove_negatives: [
    {
      title: "File Disputes",
      description: "Challenge inaccurate or unverifiable negative items",
      timeframe: "30-45 days",
      affects: "payment history",
      priority: "high",
    },
    {
      title: "Negotiate Pay-for-Delete",
      description: "Ask a collector to delete the entry if you pay. They can say no",
      timeframe: "30-60 days",
      affects: "payment history",
      priority: "medium",
    },
  ],
  build_credit: [
    {
      title: "Open Secured Credit Card",
      description: "Start building positive payment history",
      timeframe: "Immediate",
      affects: "payment history",
      priority: "high",
    },
    {
      title: "Become Authorized User",
      description: "Ask someone with a good record to add you to their card",
      timeframe: "30 days",
      affects: "length of history",
      priority: "high",
    },
  ],
  emergency_fund: [
    {
      title: "Set a Savings Target",
      description: "Pick an amount and track what you put aside",
      timeframe: "Ongoing",
      affects: "savings",
      priority: "high",
      href: "/financial/savings",
    },
  ],
  reduce_subscriptions: [
    {
      title: "Review Your Subscriptions",
      description: "List what you pay for and cancel what you don't use",
      timeframe: "Immediate",
      affects: "monthly spending",
      priority: "high",
      href: "/subscriptions",
    },
  ],
  pay_off_debt: [
    {
      title: "List Your Debts",
      description: "Add each balance and rate, then choose a payoff order",
      timeframe: "Immediate",
      affects: "interest costs",
      priority: "high",
      href: "/financial/debt",
    },
  ],
  budget_better: [
    {
      title: "Set a Budget",
      description: "Give each spending category a monthly limit",
      timeframe: "Immediate",
      affects: "monthly spending",
      priority: "high",
      href: "/financial/budget",
    },
  ],
  start_investing: [
    {
      title: "See Your Investments Page",
      description: "Track what you already hold before adding more",
      timeframe: "When you're ready",
      affects: "investments",
      priority: "medium",
      href: "/investments",
    },
  ],
  save_for_retirement: [
    {
      title: "Add a Retirement Goal",
      description: "Set an amount and a date to work toward",
      timeframe: "Ongoing",
      affects: "savings",
      priority: "medium",
      href: "/financial/goals",
    },
  ],
};

export function PersonalizedActionPlan({
  selectedGoals,
  currentScore,
  targetScore,
  timeframe,
}: PersonalizedActionPlanProps) {
  // Combine action steps from all selected goals
  const allSteps: ActionStep[] = [];
  const seenTitles = new Set<string>();

  selectedGoals.forEach((goalId) => {
    const steps = goalActionPlans[goalId] || [];
    steps.forEach((step) => {
      if (!seenTitles.has(step.title)) {
        seenTitles.add(step.title);
        allSteps.push(step);
      }
    });
  });

  // Sort by priority
  const sortedSteps = allSteps.sort((a, b) => {
    const priorityOrder = { high: 0, medium: 1, low: 2 };
    return priorityOrder[a.priority] - priorityOrder[b.priority];
  });

  // Take top 5 steps
  const topSteps = sortedSteps.slice(0, 5);

  if (topSteps.length === 0) {
    return null;
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 p-6">
      <div className="flex items-center gap-2 mb-4">
        <SparklesIcon className="w-6 h-6 text-emerald-600" />
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          Your Personalized Action Plan
        </h2>
      </div>
      <p className="text-sm text-gray-600 dark:text-slate-300 mb-6">
        Based on the goals you picked, here are steps to consider:
      </p>

      <div className="space-y-4">
        {topSteps.map((step, index) => (
          <div
            key={step.title}
            className={`p-4 rounded-lg border-2 ${
              step.priority === "high"
                ? "border-emerald-200 bg-emerald-50"
                : "border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900"
            }`}
          >
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-start gap-3">
                <div
                  aria-hidden="true"
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 ${
                    step.priority === "high"
                      ? "bg-emerald-600 text-white"
                      : "bg-gray-300 text-gray-700 dark:text-slate-200"
                  }`}
                >
                  {index + 1}
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white">
                    {step.title}
                  </h3>
                  <p className="text-sm text-gray-600 dark:text-slate-300 mt-1">
                    {step.description}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 mt-3 ml-11 text-xs">
              <div className="flex items-center gap-1 text-gray-600 dark:text-slate-300">
                <ClockIcon className="w-4 h-4" />
                <span>{step.timeframe}</span>
              </div>
              <div className="flex items-center gap-1 text-emerald-600 font-semibold">
                <CheckCircleIcon className="w-4 h-4" />
                <span>Affects {step.affects}</span>
              </div>
              {step.href && (
                <Link
                  href={step.href}
                  aria-label={`Open: ${step.title}`}
                  className="font-semibold text-emerald-700 underline underline-offset-2 dark:text-emerald-300"
                >
                  Open
                </Link>
              )}
              {step.priority === "high" && (
                <span className="bg-emerald-600 text-white px-2 py-0.5 rounded-full text-xs font-medium">
                  High Priority
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
