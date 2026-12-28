import { Suspense } from "react";
import SmartBudgetManagement from "@/components/financial/SmartBudgetManagement";
import LoadingSkeleton from "@/components/ui/LoadingSkeleton";

export const metadata = {
  title: "Smart Budget | Fynvita",
  description: "Your spending against each budget, with changes to consider",
};

function SmartBudgetLoadingSkeleton() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="space-y-6 animate-pulse">
          {/* Header */}
          <div className="h-12 bg-gray-200 dark:bg-slate-700 rounded w-1/3 mb-6"></div>

          {/* Overview Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="bg-white dark:bg-slate-800 rounded-lg shadow p-6"
              >
                <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-1/2 mb-4"></div>
                <div className="h-8 bg-gray-200 dark:bg-slate-700 rounded w-3/4"></div>
              </div>
            ))}
          </div>

          {/* Main Content */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white dark:bg-slate-800 rounded-lg shadow p-6">
              <div className="h-6 bg-gray-200 dark:bg-slate-700 rounded w-1/3 mb-6"></div>
              <div className="space-y-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-20 bg-gray-200 dark:bg-slate-700 rounded"
                  ></div>
                ))}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
              <div className="h-6 bg-gray-200 dark:bg-slate-700 rounded w-1/2 mb-6"></div>
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-16 bg-gray-200 dark:bg-slate-700 rounded"
                  ></div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SmartBudgetFynvitaage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            Smart Budget
          </h1>
          <p className="mt-2 text-gray-600 dark:text-slate-300">
            Your spending against each budget, with changes to consider
          </p>
        </div>
        <Suspense fallback={<SmartBudgetLoadingSkeleton />}>
          <SmartBudgetManagement />
        </Suspense>
      </div>
    </div>
  );
}
