"use client";

import { SCORE_RANGES, TIMEFRAMES } from "./goal-options";
import { CARD } from "./step-styles";

interface ImpactCalculatorProps {
  currentScore: string;
  targetScore: string;
  timeframe: string;
  selectedGoals: string[];
}

const MAX_BENEFITS = 3;

/** What a goal can depend on. Possibilities only: nothing here can price a loan. */
const goalImpacts: Record<string, { benefit: string; detail: string }> = {
  buy_home: {
    benefit: "Mortgage rates can depend on your score",
    detail: "A lower rate means less interest over the life of the loan",
  },
  buy_car: {
    benefit: "Auto loan rates can depend on your score",
    detail: "A lower rate means less interest on the loan",
  },
  credit_cards: {
    benefit: "Some cards ask for stronger credit",
    detail: "Premium cards usually ask for good to excellent credit",
  },
  lower_rates: {
    benefit: "Refinancing offers can depend on your score",
    detail: "A lower rate can lower your monthly payment",
  },
  remove_negatives: {
    benefit: "You can dispute items that are wrong",
    detail: "Bureaus must correct or delete what they cannot verify",
  },
  build_credit: {
    benefit: "A longer payment record can help",
    detail: "Payment history is part of how scores are worked out",
  },
};

/**
 * Restates the ranges the user picked. This used to turn them into "+155"
 * and "26 points/month" and call it a forecast; no point gain can be promised,
 * so it now gives the distance in ranges and says what it cannot know.
 */
export function ImpactCalculator({
  currentScore,
  targetScore,
  timeframe,
  selectedGoals,
}: ImpactCalculatorProps) {
  const currentIndex = SCORE_RANGES.findIndex((r) => r.id === currentScore);
  const targetIndex = SCORE_RANGES.findIndex((r) => r.id === targetScore);
  if (currentIndex < 0 || targetIndex <= currentIndex) return null;

  const current = SCORE_RANGES[currentIndex];
  const target = SCORE_RANGES[targetIndex];
  const timeframeLabel = TIMEFRAMES.find((t) => t.id === timeframe)?.label;
  const benefits = selectedGoals.flatMap((id) =>
    goalImpacts[id] ? [{ id, ...goalImpacts[id] }] : [],
  );
  const hiddenCount = benefits.length - MAX_BENEFITS;

  return (
    <section aria-labelledby="goal-summary" className={CARD}>
      <h2
        id="goal-summary"
        className="mb-2 text-lg font-semibold text-gray-900 dark:text-white"
      >
        What you told us
      </h2>
      <p className="text-gray-700 dark:text-slate-200">
        You&apos;re at {current.label} ({current.description.toLowerCase()}) and
        aiming for {target.label} ({target.description.toLowerCase()}).
        {timeframeLabel && ` You want to check in after ${timeframeLabel}.`}
      </p>
      <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">
        We can&apos;t predict how much a score will change or how long it will
        take. Both depend on what is on your report.
      </p>

      {benefits.length > 0 && (
        <>
          <h3 className="mb-2 mt-4 text-sm font-semibold text-gray-900 dark:text-white">
            Why credit matters for these goals
          </h3>
          <ul className="space-y-3">
            {benefits.slice(0, MAX_BENEFITS).map((impact) => (
              <li key={impact.id}>
                <p className="text-sm font-medium text-gray-900 dark:text-white">
                  {impact.benefit}
                </p>
                <p className="text-xs text-gray-600 dark:text-slate-300">
                  {impact.detail}
                </p>
              </li>
            ))}
          </ul>
          {hiddenCount > 0 && (
            <p className="mt-2 text-xs text-gray-600 dark:text-slate-300">
              and {hiddenCount} more of your goals
            </p>
          )}
        </>
      )}
    </section>
  );
}
