import { Suspense } from "react";
import { PageHeader } from "@/components/credit/ScreenParts";
import DisputeList from "@/components/disputes/DisputeList";
import DisputeStats from "@/components/disputes/DisputeStats";

export const metadata = {
  title: "Disputes | Fynvita",
  description: "Manage your credit report disputes",
};

export default function DisputesPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <PageHeader title="Credit disputes">
          Check what the bureaus report about you, and follow up on what you
          have disputed.
        </PageHeader>

        {/* The components below start at h3, so each needs an h2 above it. */}
        <h2 className="sr-only">Dispute summary</h2>
        <Suspense fallback={<StatsLoadingSkeleton />}>
          <DisputeStats />
        </Suspense>

        <h2 className="sr-only">Your disputes</h2>
        <Suspense fallback={<ListLoadingSkeleton />}>
          <DisputeList />
        </Suspense>
    </div>
  );
}

// Loading Skeletons
function StatsLoadingSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-6 animate-pulse"
        >
          <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-1/2 mb-4"></div>
          <div className="h-8 bg-gray-200 dark:bg-slate-700 rounded w-3/4"></div>
        </div>
      ))}
    </div>
  );
}

function ListLoadingSkeleton() {
  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700">
      <div className="p-6 border-b border-gray-200 dark:border-slate-700 animate-pulse">
        <div className="h-10 bg-gray-200 dark:bg-slate-700 rounded w-1/3"></div>
      </div>
      <div className="divide-y divide-gray-200 dark:divide-slate-700">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="p-6 animate-pulse">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <div className="h-6 bg-gray-200 dark:bg-slate-700 rounded w-1/2 mb-2"></div>
                <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-3/4"></div>
              </div>
              <div className="h-8 bg-gray-200 dark:bg-slate-700 rounded w-24"></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
