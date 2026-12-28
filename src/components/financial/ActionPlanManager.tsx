"use client";

/**
 * Lists the coach's recommendations with their steps.
 *
 * Read-only: no endpoint stores which steps a person has finished, so the page
 * does not offer a checkbox that would be forgotten on the next visit.
 */

import Link from "next/link";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
} from "./LoadStates";
import { fetchJson, useLoad } from "./useLoad";

interface PlanStep {
  id: string;
  order: number;
  title: string;
  description: string;
}

interface Plan {
  id: string;
  title: string;
  description: string;
  rationale?: string;
  priority: "critical" | "high" | "medium" | "low";
  timeframe: string;
  actionSteps?: PlanStep[];
}

const PRIORITY_LABEL: Record<Plan["priority"], string> = {
  critical: "Do first",
  high: "High priority",
  medium: "Medium priority",
  low: "Low priority",
};

const TIMEFRAME_LABEL: Record<string, string> = {
  immediate: "Start now",
  short_term: "Short term",
  medium_term: "Medium term",
  long_term: "Long term",
};

async function loadPlans(): Promise<Plan[]> {
  const body = await fetchJson<{ recommendations?: Plan[] }>(
    "/api/ai/financial-coach/recommendations",
  );
  return body.recommendations ?? [];
}

function PlanCard({ plan }: { plan: Plan }) {
  const steps = [...(plan.actionSteps ?? [])].sort((a, b) => a.order - b.order);
  const timeframe = TIMEFRAME_LABEL[plan.timeframe];

  return (
    <li className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
        {plan.title}
      </h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-slate-300">
        {[PRIORITY_LABEL[plan.priority], timeframe].filter(Boolean).join(", ")}
      </p>
      <p className="mt-3 text-gray-700 dark:text-slate-200">
        {plan.description}
      </p>
      {plan.rationale && (
        <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">
          Why: {plan.rationale}
        </p>
      )}
      {steps.length > 0 && (
        <ol className="mt-4 list-decimal pl-5 space-y-2 text-sm text-gray-900 dark:text-white">
          {steps.map((step) => (
            <li key={step.id}>
              <span className="font-medium">{step.title}</span>
              {step.description && (
                <span className="block text-gray-600 dark:text-slate-300">
                  {step.description}
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

export default function ActionPlanManager() {
  const { data, loading, failed, reload } = useLoad(loadPlans);

  if (loading) return <LoadingPanel label="Loading your action plan" />;
  if (failed || !data) {
    return (
      <LoadError
        message="Your action plan could not be loaded."
        onRetry={reload}
      />
    );
  }
  if (data.length === 0) {
    return (
      <EmptyPanel title="No steps yet">
        <p className="text-gray-600 dark:text-slate-300 mb-4">
          Steps appear here once there is enough account activity to work from.
        </p>
        <Link href="/financial/accounts" className={ACTION_CLASS}>
          Link an account
        </Link>
      </EmptyPanel>
    );
  }

  return (
    <ul className="space-y-6">
      {data.map((plan) => (
        <PlanCard key={plan.id} plan={plan} />
      ))}
    </ul>
  );
}
