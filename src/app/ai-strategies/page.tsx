"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import StrategyRecommendation from "@/components/ai-strategies/StrategyRecommendation";
import ExecutionPlan from "@/components/ai-strategies/ExecutionPlan";
import PredictiveAnalysis from "@/components/ai-strategies/PredictiveAnalysis";
import type {
  AIStrategySummary,
  StrategyExecutionPlanSummary,
} from "@/types/ai-strategy";

async function requestStrategies(
  loanId: string,
  signal: AbortSignal,
): Promise<AIStrategySummary[]> {
  const response = await fetch("/api/ai/recommend-strategy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ loan_id: loanId }),
    signal,
  });

  if (!response.ok) {
    throw new Error("Failed to fetch strategies");
  }

  // The route answers { success, recommendation, timestamp }, where
  // recommendation is the list of strategies. An answer without it failed;
  // shown as an empty list it would say this loan has no strategies. So did
  // one that says it failed, and one about another loan is not this loan's.
  const data = (await response.json()) as {
    success?: boolean;
    recommendation?: AIStrategySummary[];
  };
  if (
    data.success !== true ||
    !Array.isArray(data.recommendation) ||
    data.recommendation.some((strategy) => strategy.loan_id !== loanId)
  ) {
    throw new Error("Failed to fetch strategies");
  }
  return data.recommendation;
}

async function requestPlan(
  strategy: AIStrategySummary,
  signal: AbortSignal,
): Promise<StrategyExecutionPlanSummary> {
  const response = await fetch("/api/ai/orchestrate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      strategy_id: strategy.recommendation_id,
      loan_id: strategy.loan_id,
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error("Failed to generate execution plan");
  }

  // A plan for another strategy or loan is not this strategy's plan.
  const data = (await response.json()) as {
    success?: boolean;
    orchestration?: StrategyExecutionPlanSummary;
  };
  const plan = data.orchestration;
  if (
    data.success !== true ||
    !plan ||
    plan.recommendation_id !== strategy.recommendation_id ||
    plan.loan_id !== strategy.loan_id
  ) {
    throw new Error("Failed to generate execution plan");
  }
  return plan;
}

function messageOf(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

function AIStrategiesContent() {
  const loanId = useSearchParams().get("loan");
  if (!loanId) return <NoLoanSelected />;
  // Keyed by the loan: another loan starts from nothing in the same render,
  // so no strategy, plan or error of the last one is drawn under it, and
  // leaving a loan cancels what it was waiting on.
  return <LoanStrategies key={loanId} loanId={loanId} />;
}

function NoLoanSelected() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 p-8">
      <div className="max-w-7xl mx-auto">
        <div className="bg-white dark:bg-slate-800 rounded-lg shadow-sm p-12 text-center">
          <svg
            className="w-16 h-16 text-gray-400 dark:text-slate-500 mx-auto mb-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
            />
          </svg>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
            No Loan Selected
          </h2>
          <p className="text-gray-600 dark:text-slate-300 mb-6">
            Please select a loan from your portfolio to view AI-powered
            strategies
          </p>
          <a
            href="/student-loans"
            className="inline-block px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            Go to Student Loans
          </a>
        </div>
      </div>
    </div>
  );
}

function LoanStrategies({ loanId }: { loanId: string }) {
  // null until a fetch succeeds: after a failure the page cannot say the loan
  // has no strategies, only that it could not get them.
  const [strategies, setStrategies] = useState<AIStrategySummary[] | null>(null);
  const [selectedStrategy, setSelectedStrategy] =
    useState<AIStrategySummary | null>(null);
  const [executionPlan, setExecutionPlan] =
    useState<StrategyExecutionPlanSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    "recommendations" | "execution" | "predictions"
  >("recommendations");

  // The plan the page is waiting on. A newer plan replaces it: however a
  // replaced request ends, it must not touch the page. Leaving this loan
  // unmounts this state, plan and all.
  const planRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const request = new AbortController();
    void requestStrategies(loanId, request.signal)
      .then(
        (list) => ({ list, error: null }),
        (err: unknown) => ({ list: null, error: messageOf(err, "An error occurred") }),
      )
      .then((answer) => {
        if (request.signal.aborted) return;
        setStrategies(answer.list);
        setSelectedStrategy(answer.list?.[0] ?? null);
        setError(answer.error);
        setLoading(false);
      });
    return () => request.abort();
  }, [loanId]);

  const handleGenerateExecutionPlan = async (strategy: AIStrategySummary) => {
    planRequest.current?.abort();
    const request = new AbortController();
    planRequest.current = request;
    setError(null);
    setExecutionPlan(null);
    const answer = await requestPlan(strategy, request.signal).then(
      (plan) => ({ plan, error: null }),
      (err: unknown) => ({
        plan: null,
        error: messageOf(err, "Failed to generate execution plan"),
      }),
    );
    if (request.signal.aborted) return;
    setError(answer.error);
    if (answer.plan) {
      setExecutionPlan(answer.plan);
      setActiveTab("execution");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-slate-900 p-8">
        <div className="max-w-7xl mx-auto">
          <div className="animate-pulse">
            <div className="h-8 bg-gray-200 dark:bg-slate-700 rounded w-1/3 mb-8"></div>
            <div className="h-96 bg-gray-200 dark:bg-slate-700 rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-slate-300 mb-2">
            <a href="/student-loans" className="hover:text-blue-600">
              Student Loans
            </a>
            <span>/</span>
            <span>AI Strategies</span>
          </div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            AI-Powered Strategies
          </h1>
          <p className="text-gray-600 dark:text-slate-300 mt-2">
            Personalized recommendations powered by 300+ AI models
          </p>
        </div>

        {/* Error Message */}
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-red-800">{error}</p>
          </div>
        )}

        {/* Tabs */}
        <div className="bg-white dark:bg-slate-800 rounded-lg shadow-sm mb-6">
          <div className="border-b border-gray-200 dark:border-slate-700">
            <nav className="flex -mb-px">
              <button
                onClick={() => setActiveTab("recommendations")}
                className={`px-6 py-4 text-sm font-medium border-b-2 transition-colors ${activeTab === "recommendations" ? "border-blue-600 text-blue-600" : "border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-slate-200 dark:text-slate-200 hover:border-gray-300 dark:border-slate-600"}`}
              >
                Strategy Recommendations
              </button>
              <button
                onClick={() => setActiveTab("execution")}
                className={`px-6 py-4 text-sm font-medium border-b-2 transition-colors ${activeTab === "execution" ? "border-blue-600 text-blue-600" : "border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-slate-200 dark:text-slate-200 hover:border-gray-300 dark:border-slate-600"}`}
                disabled={!executionPlan}
              >
                Execution Plan
              </button>
              <button
                onClick={() => setActiveTab("predictions")}
                className={`px-6 py-4 text-sm font-medium border-b-2 transition-colors ${activeTab === "predictions" ? "border-blue-600 text-blue-600" : "border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-slate-200 dark:text-slate-200 hover:border-gray-300 dark:border-slate-600"}`}
                disabled={!selectedStrategy}
              >
                Predictive Analysis
              </button>
            </nav>
          </div>

          {/* Tab Content */}
          <div className="p-6">
            {activeTab === "recommendations" && (
              <div className="space-y-6">
                {strategies === null ? null : strategies.length === 0 ? (
                  <div className="text-center py-12">
                    <p className="text-gray-500 dark:text-slate-400">
                      No strategies available for this loan
                    </p>
                  </div>
                ) : (
                  strategies.map((strategy, index) => (
                    <StrategyRecommendation
                      key={strategy.recommendation_id}
                      strategy={strategy}
                      rank={index + 1}
                      isSelected={
                        selectedStrategy?.recommendation_id ===
                        strategy.recommendation_id
                      }
                      onSelect={() => setSelectedStrategy(strategy)}
                      onGenerateExecutionPlan={() =>
                        handleGenerateExecutionPlan(strategy)
                      }
                    />
                  ))
                )}
              </div>
            )}

            {activeTab === "execution" && executionPlan && (
              <ExecutionPlan plan={executionPlan} />
            )}

            {activeTab === "predictions" && selectedStrategy && (
              <PredictiveAnalysis
                analysis={selectedStrategy.predictive_analysis}
              />
            )}
          </div>
        </div>

        {/* AI Confidence Badge */}
        {selectedStrategy && (
          <div className="bg-gradient-to-r from-blue-50 to-blue-50 rounded-lg p-6 border border-blue-200">
            <div className="flex items-center gap-4">
              <div className="flex-shrink-0">
                <div className="w-16 h-16 bg-blue-600 rounded-full flex items-center justify-center">
                  <span className="text-2xl font-bold text-white">
                    {Math.round(selectedStrategy.ai_confidence_score * 100)}%
                  </span>
                </div>
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">
                  AI Confidence Score
                </h3>
                <p className="text-sm text-gray-700 dark:text-slate-200">
                  Our AI models are{" "}
                  {Math.round(selectedStrategy.ai_confidence_score * 100)}%
                  confident in this strategy based on analysis of similar cases
                  and federal regulations.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AIStrategiesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-lg">Loading...</div>
        </div>
      }
    >
      <AIStrategiesContent />
    </Suspense>
  );
}
