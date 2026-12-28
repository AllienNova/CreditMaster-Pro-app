"use client";

/**
 * The person's financial vitality score.
 *
 * `score` is null when none of its components has data for this person
 * (vitality-score-service.ts), and is shown as "not enough data", never as 0.
 * The card takes the score as a prop so one page never asks for it twice.
 *
 * It does not read /api/financial/health-score: that calculator still awards
 * points for missing data and scores insurance with a placeholder.
 */

import Link from "next/link";
import { ACTION_CLASS } from "./LoadStates";

export interface HealthScoreCardProps {
  score: number | null;
  trend: "improving" | "declining" | "stable";
}

const TREND_TEXT = {
  improving: "Up over the last two weeks",
  declining: "Down over the last two weeks",
  // The service also answers "stable" when it has too little history to compare.
  stable: null,
} as const;

export default function HealthScoreCard({ score, trend }: HealthScoreCardProps) {
  const trendText = TREND_TEXT[trend];

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
        Financial Health Score
      </h2>
      {score === null ? (
        <>
          <p className="text-gray-600 dark:text-slate-300 mb-4">
            Not enough data yet. The score uses your linked accounts, budgets,
            credit score and investments.
          </p>
          <Link href="/financial/accounts" className={ACTION_CLASS}>
            Link an account
          </Link>
        </>
      ) : (
        <>
          <p className="text-4xl font-bold text-gray-900 dark:text-white">
            {score}/100
          </p>
          <div
            className="mt-3 h-2 w-full bg-gray-200 dark:bg-slate-700 rounded-full"
            aria-hidden="true"
          >
            <div
              className="h-2 bg-emerald-600 rounded-full"
              style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
            />
          </div>
          {trendText && (
            <p className="mt-3 text-sm text-gray-600 dark:text-slate-300">
              {trendText}
            </p>
          )}
          <p className="mt-3 text-sm text-gray-600 dark:text-slate-300">
            Calculated only from the areas we have your data for. This is not a
            credit score.
          </p>
        </>
      )}
    </div>
  );
}
