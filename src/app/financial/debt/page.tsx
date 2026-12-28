import { Suspense } from "react";
import { Metadata } from "next";
import DebtPayoffPlanner from "@/components/financial/DebtPayoffPlanner";

export const metadata: Metadata = {
  title: "Debt Payoff Planner | Fynvita",
  description:
    "See when your debts could be paid off and compare payoff orders",
};

function DebtLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="bg-white dark:bg-slate-800 rounded-lg shadow p-6"
          >
            <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-1/2 mb-4"></div>
            <div className="h-8 bg-gray-200 dark:bg-slate-700 rounded w-3/4"></div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DebtPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            Debt Payoff Planner
          </h1>
          <p className="mt-2 text-gray-600 dark:text-slate-400">
            See when your debts could be paid off and compare payoff orders.
          </p>
        </div>


        {/* Main Content */}
        <Suspense fallback={<DebtLoadingSkeleton />}>
          <DebtPayoffPlanner />
        </Suspense>

        {/* Educational Section */}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
              Avalanche Method
            </h2>
            <p className="text-sm text-gray-600 dark:text-slate-400">
              Pay off debts with the highest interest rates first. For the same monthly payment, this usually costs the least interest.
            </p>
          </div>
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
              Snowball Method
            </h2>
            <p className="text-sm text-gray-600 dark:text-slate-400">
              Pay off smallest balances first for quick wins. You clear individual debts sooner, though it can cost more interest overall.
            </p>
          </div>
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
              Hybrid Method
            </h2>
            <p className="text-sm text-gray-600 dark:text-slate-400">
              Weighs interest rate and balance together to set the order.
            </p>
          </div>
        </div>

        {/* Tips Section */}
        <div className="mt-8 bg-white dark:bg-slate-800 rounded-xl shadow p-6">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
            Tips for Faster Debt Payoff
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex items-start gap-3">
              <p className="text-sm text-gray-600 dark:text-slate-400">
                <strong className="text-gray-900 dark:text-white">
                  Automate payments
                </strong>{" "}
                - Set up automatic payments to never miss a due date
              </p>
            </div>
            <div className="flex items-start gap-3">
              <p className="text-sm text-gray-600 dark:text-slate-400">
                <strong className="text-gray-900 dark:text-white">
                  Round up payments
                </strong>{" "}
                - Pay $300 instead of $285 to chip away faster
              </p>
            </div>
            <div className="flex items-start gap-3">
              <p className="text-sm text-gray-600 dark:text-slate-400">
                <strong className="text-gray-900 dark:text-white">
                  Use windfalls wisely
                </strong>{" "}
                - Apply tax refunds and bonuses to debt
              </p>
            </div>
            <div className="flex items-start gap-3">
              <p className="text-sm text-gray-600 dark:text-slate-400">
                <strong className="text-gray-900 dark:text-white">
                  Negotiate rates
                </strong>{" "}
                - Call creditors to request lower interest rates
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
