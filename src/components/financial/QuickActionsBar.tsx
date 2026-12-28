"use client";

/**
 * Quick Actions Bar Component
 *
 * Provides quick navigation to all financial tools and features.
 */

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

interface QuickAction {
  label: string;
  href: string;
  icon: string;
  description: string;
}

const quickActions: QuickAction[] = [
  {
    label: "Smart Budget",
    href: "/financial/smart-budget",
    icon: "calculator",
    description: "Plan spending by category",
  },
  {
    label: "Financial Goals",
    href: "/financial/goals",
    icon: "target",
    description: "Track your goals",
  },
  {
    label: "Spending Analysis",
    href: "/financial/spending",
    icon: "chart-bar",
    description: "Analyze spending patterns",
  },
  {
    label: "Bills & Negotiation",
    href: "/financial/bills",
    icon: "document-text",
    description: "Manage and negotiate bills",
  },
  {
    label: "Savings Optimizer",
    href: "/financial/savings",
    icon: "banknotes",
    description: "See your cash and savings",
  },
  {
    label: "Health Score",
    href: "/dashboard/vitality",
    icon: "trending-up",
    description: "View financial health details",
  },
];

export default function QuickActionsBar() {
  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
        Quick Actions
      </h2>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {quickActions.map((action) => (
          <Link
            key={action.href}
            href={action.href}
            className="rounded-lg p-4 border border-gray-200 dark:border-slate-700 hover:border-emerald-600 transition-colors"
          >
            <div className="text-center">
              <Icon name={action.icon} className="w-8 h-8 mx-auto mb-2" />
              <div className="text-sm font-semibold text-gray-900 dark:text-white mb-1">
                {action.label}
              </div>
              <div className="text-xs text-gray-600 dark:text-slate-300 hidden md:block">
                {action.description}
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* Additional Actions */}
      <div className="mt-6 pt-4 border-t border-gray-200 dark:border-slate-700 flex flex-wrap gap-3">
        <Link
          href="/financial/transactions"
          className="inline-flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-slate-700 rounded-lg text-sm font-medium text-gray-700 dark:text-slate-200 transition-colors"
        >
          <Icon name="credit-card" className="w-4 h-4" />
          <span>Transactions</span>
        </Link>
        <Link
          href="/financial/reports"
          className="inline-flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-slate-700 rounded-lg text-sm font-medium text-gray-700 dark:text-slate-200 transition-colors"
        >
          <Icon name="document-chart" className="w-4 h-4" />
          <span>Reports</span>
        </Link>
        <Link
          href="/financial/settings"
          className="inline-flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-slate-700 rounded-lg text-sm font-medium text-gray-700 dark:text-slate-200 transition-colors"
        >
          <Icon name="cog" className="w-4 h-4" />
          <span>Settings</span>
        </Link>
      </div>
    </div>
  );
}
