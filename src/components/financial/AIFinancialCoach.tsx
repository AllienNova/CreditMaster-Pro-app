"use client";

/**
 * AI Financial Coach overview.
 *
 * Shows figures from the person's own accounts and the server's
 * recommendations. Two things the dashboard endpoint sends are left out on
 * purpose: the health score, which awards points for data it does not have,
 * and the dollar savings on recommendations, which rest on fixed assumptions.
 */

import { useCallback, useState } from "react";
import Link from "next/link";
import {
  toCoachDashboardView,
  type CoachDashboardView,
  type CoachRecommendationView,
  type CoachSnapshotView,
} from "@/lib/financial/coach-dashboard-view";
import { Modal } from "@/components/ui";
import { StatTile } from "./AccountRows";
import {
  ACTION_CLASS,
  EmptyPanel,
  LoadError,
  LoadingPanel,
  formatUsd,
} from "./LoadStates";
import { fetchJson, useLoad } from "./useLoad";

const MIN_QUESTION_LENGTH = 10;
const MAX_QUESTION_LENGTH = 500;
const RATE_LIMITED = 429;

interface CoachAdvice {
  answer: string;
  actionSteps?: string[];
}

async function loadDashboard(): Promise<CoachDashboardView> {
  return toCoachDashboardView(
    await fetchJson<unknown>("/api/ai/financial-coach/dashboard"),
  );
}

async function askCoach(question: string): Promise<CoachAdvice> {
  const response = await fetch("/api/ai/financial-coach/advice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
  if (response.status === RATE_LIMITED) {
    throw new Error("Too many questions at once. Try again in a minute.");
  }
  const result = response.ok ? await response.json() : null;
  if (!result?.data?.advice?.answer) {
    throw new Error("The coach could not answer just now. Please try again.");
  }
  return result.data.advice as CoachAdvice;
}

function hasFigures(snapshot: CoachSnapshotView): boolean {
  return [
    snapshot.netWorth,
    snapshot.totalDebt,
    snapshot.monthlyIncome,
    snapshot.monthlyExpenses,
  ].some((value) => value !== 0);
}

function Snapshot({ snapshot }: { snapshot: CoachSnapshotView }) {
  if (!hasFigures(snapshot)) {
    return (
      <EmptyPanel title="No account figures yet">
        <p className="text-gray-600 dark:text-slate-300 mb-4">
          Link an account so the coach can work from your own numbers.
        </p>
        <Link href="/financial/accounts" className={ACTION_CLASS}>
          Link an account
        </Link>
      </EmptyPanel>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      <StatTile label="Net worth" value={formatUsd(snapshot.netWorth)} />
      <StatTile label="Total debt" value={formatUsd(snapshot.totalDebt)} />
      <StatTile
        label="Savings cover"
        value={
          snapshot.monthlyExpenses > 0
            ? `${snapshot.emergencyFundMonths.toFixed(1)} months of expenses`
            : "Needs spending history"
        }
      />
    </div>
  );
}

function RecommendationItem({ rec }: { rec: CoachRecommendationView }) {
  return (
    <li className="border border-gray-200 dark:border-slate-700 rounded-lg p-4">
      <h3 className="font-semibold text-gray-900 dark:text-white mb-1">
        {rec.title}
      </h3>
      {rec.type === "warning" && (
        <p className="text-sm font-medium text-red-600 mb-1">Look at this first</p>
      )}
      <p className="text-sm text-gray-600 dark:text-slate-300">
        {rec.description}
      </p>
      {rec.action && (
        <p className="mt-2 text-sm text-gray-900 dark:text-white">
          <span className="font-medium">First step:</span> {rec.action}
        </p>
      )}
    </li>
  );
}

function AskCoachDialog({ onClose }: { onClose: () => void }) {
  const [question, setQuestion] = useState("");
  const [advice, setAdvice] = useState<CoachAdvice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const ready = question.trim().length >= MIN_QUESTION_LENGTH;

  const submit = async () => {
    setAsking(true);
    setError(null);
    setAdvice(null);
    try {
      setAdvice(await askCoach(question.trim()));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Something went wrong.",
      );
    } finally {
      setAsking(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Ask your coach">
      <div className="space-y-4">
        <div>
          <label
            htmlFor="coach-question"
            className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
          >
            What would you like to know?
          </label>
          <textarea
            id="coach-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            aria-describedby="coach-question-hint"
            maxLength={MAX_QUESTION_LENGTH}
            rows={4}
            className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white rounded-lg"
          />
          <p
            id="coach-question-hint"
            className="mt-1 text-sm text-gray-600 dark:text-slate-300"
          >
            {MIN_QUESTION_LENGTH} to {MAX_QUESTION_LENGTH} characters. Answers
            are general education, not financial advice.
          </p>
        </div>
        <button
          type="button"
          onClick={submit}
          disabled={asking || !ready}
          className={`${ACTION_CLASS} w-full disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          {asking ? "Asking..." : "Ask"}
        </button>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        {advice && (
          <div
            role="status"
            className="border border-gray-200 dark:border-slate-700 rounded-lg p-4 text-sm text-gray-900 dark:text-white"
          >
            <p className="whitespace-pre-wrap">{advice.answer}</p>
            {advice.actionSteps && advice.actionSteps.length > 0 && (
              <ol className="mt-3 list-decimal pl-5 space-y-1">
                {advice.actionSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

export default function AIFinancialCoach() {
  const { data, loading, failed, reload } = useLoad(loadDashboard);
  const [asking, setAsking] = useState(false);
  const closeDialog = useCallback(() => setAsking(false), []);

  if (loading) return <LoadingPanel label="Loading your coach overview" />;
  if (failed || !data) {
    return (
      <LoadError
        message="Your coach overview could not be loaded."
        onRetry={reload}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Snapshot snapshot={data.snapshot} />

      <section
        aria-labelledby="coach-recommendations"
        className="bg-white dark:bg-slate-800 rounded-xl shadow p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <h2
            id="coach-recommendations"
            className="text-xl font-semibold text-gray-900 dark:text-white"
          >
            Recommendations
          </h2>
          <button
            type="button"
            onClick={() => setAsking(true)}
            className={ACTION_CLASS}
          >
            Ask your coach
          </button>
        </div>
        {data.recommendations.length === 0 ? (
          <p className="text-gray-600 dark:text-slate-300">
            No recommendations yet. They appear once there is enough account
            activity to work from.
          </p>
        ) : (
          <>
            <ul className="space-y-4">
              {data.recommendations.map((rec) => (
                <RecommendationItem key={rec.id} rec={rec} />
              ))}
            </ul>
            <Link
              href="/financial/coach/action-plan"
              className="mt-4 inline-block text-sm font-medium text-emerald-600 underline"
            >
              See every step
            </Link>
          </>
        )}
      </section>

      {asking && <AskCoachDialog onClose={closeDialog} />}
    </div>
  );
}
