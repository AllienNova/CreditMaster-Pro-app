"use client";

import AIInsightsPanel from "@/components/financial/AIInsightsPanel";

/**
 * Overall score and next steps, from /api/financial/ai-insights.
 *
 * The API exposes the overall score only, so there is no per-area breakdown.
 * There is no ranking against other users: we hold no comparison data.
 */
export default function VitalityScorePage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 px-4 py-6 sm:p-6">
      <div className="max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          Financial vitality
        </h1>
        <p className="mt-1 mb-6 text-gray-600 dark:text-slate-300">
          One score for the parts of your finances you have connected.
        </p>
        <AIInsightsPanel />
      </div>
    </div>
  );
}
