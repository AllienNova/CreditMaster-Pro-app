/**
 * Works out how to split a payment across cards to lower utilization.
 *
 * Cards start from the reader's own accounts and can be edited or added. The
 * result is utilization before and after, never a number of score points.
 */

"use client";

import { useState } from "react";
import {
  BODY_CLASS,
  ErrorPanel,
  Field,
  formatDollars,
  HEADING_CLASS,
  LoadingPanel,
  PANEL_CLASS,
  parseAmount,
  SECONDARY_BUTTON_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";
import { CardRowFields } from "./CardRowFields";
import {
  overallPercent,
  percentUsed,
  planPayments,
  TARGET_PERCENT,
  type CardFigures,
} from "./card-plan";
import { toFigures, useCardRows } from "./useCardRows";

function Plan({ cards, cash }: { cards: CardFigures[]; cash: number }) {
  const plan = planPayments(cards, cash);
  return (
    <div className="mt-6" aria-live="polite">
      <h3 className={SUBHEADING_CLASS}>How to split it</h3>
      <ul className="mt-3 divide-y divide-gray-200 dark:divide-slate-700">
        {plan.payments.map((p, i) => (
          <li
            key={`${p.name}-${i}`}
            className="flex flex-wrap justify-between gap-2 py-3 text-gray-900 dark:text-white"
          >
            <span>{p.name}</span>
            <span>
              Pay {formatDollars(p.payment)}, leaving{" "}
              {formatDollars(p.newBalance)} ({p.newPercent}% used)
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-gray-900 dark:text-white">
        Overall utilization goes from {plan.before}% to {plan.after}%.
        {plan.unspent > 0 &&
          ` You would have ${formatDollars(plan.unspent)} left over.`}
      </p>
      <p className={`mt-2 ${BODY_CLASS}`}>
        Based on the balances and limits above. Lower utilization can help a
        credit score, but how much depends on the rest of your report.
      </p>
    </div>
  );
}

export default function UtilizationOptimizer() {
  const { rows, loading, error, fromFile, add, update, remove } = useCardRows();
  const [cash, setCash] = useState("");

  if (loading) return <LoadingPanel label="Loading your cards..." />;

  const cards = rows
    .map(toFigures)
    .filter((card): card is CardFigures => card !== null);
  const amount = parseAmount(cash);

  return (
    <div className="space-y-6">
      {error && (
        <ErrorPanel message="We could not load your cards. You can still enter them below." />
      )}

      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Your cards</h2>
        <p className={`mt-1 ${BODY_CLASS}`}>
          {fromFile
            ? "Filled in from the credit accounts on file. Change anything that is out of date."
            : "Enter each card's current balance and limit."}
        </p>
        <ul className="mt-4 space-y-6">
          {rows.map((row, index) => {
            const card = toFigures(row, index);
            return (
              <li key={row.id}>
                <CardRowFields
                  row={row}
                  index={index}
                  onChange={(change) => update(row.id, change)}
                  onRemove={() => remove(row.id)}
                >
                  <p className="self-center text-sm text-gray-700 dark:text-slate-200">
                    {card
                      ? `${percentUsed(card.balance, card.limit)}% used`
                      : "Add a balance and limit"}
                  </p>
                </CardRowFields>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          onClick={add}
          className={`mt-4 ${SECONDARY_BUTTON_CLASS}`}
        >
          Add a card
        </button>
      </section>

      {cards.length > 0 && (
        <section className={PANEL_CLASS}>
          <h2 className={HEADING_CLASS}>Overall utilization</h2>
          <p className="mt-2 text-4xl font-bold text-gray-900 dark:text-white">
            {overallPercent(cards)}%
          </p>
          <p className={`mt-1 ${BODY_CLASS}`}>
            {formatDollars(cards.reduce((t, c) => t + c.balance, 0))} owed
            against {formatDollars(cards.reduce((t, c) => t + c.limit, 0))} of
            limit. A common goal is {TARGET_PERCENT}% or less.
          </p>
          <div className="mt-6 max-w-xs">
            <Field
              label="How much can you pay now? ($)"
              type="number"
              min={0}
              value={cash}
              onChange={setCash}
            />
          </div>
          {amount !== null && amount > 0 && <Plan cards={cards} cash={amount} />}
        </section>
      )}
    </div>
  );
}
