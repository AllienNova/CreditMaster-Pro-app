/**
 * Works out the date to pay each card by so a lower balance is reported.
 *
 * Balances and limits start from the reader's own accounts. The statement date
 * is not in a credit file, so the reader enters it, and no date is shown until
 * they do.
 */

"use client";

import {
  BODY_CLASS,
  ErrorPanel,
  Field,
  formatDollars,
  HEADING_CLASS,
  LoadingPanel,
  PANEL_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/components/credit/ScreenParts";
import { CardRowFields } from "./CardRowFields";
import {
  amountToTarget,
  LEAD_DAYS,
  payByDate,
  percentUsed,
  TARGET_PERCENT,
} from "./card-plan";
import { toFigures, useCardRows, type CardRow } from "./useCardRows";

const DAYS_MAX = 31;

const formatDate = (date: Date) =>
  date.toLocaleDateString("en-US", { month: "long", day: "numeric" });

function parseDay(value: string): number | null {
  const day = Number(value);
  return Number.isInteger(day) && day >= 1 && day <= DAYS_MAX ? day : null;
}

function Advice({ row, index }: { row: CardRow; index: number }) {
  const card = toFigures(row, index);
  const day = parseDay(row.statementDay);
  if (!card || day === null) {
    return (
      <p className={`mt-3 ${BODY_CLASS}`}>
        Add the balance, limit and statement date to see when to pay.
      </p>
    );
  }
  const { statement, payBy } = payByDate(day, new Date());
  const amount = amountToTarget(card);
  return (
    <p className="mt-3 text-gray-900 dark:text-white">
      {percentUsed(card.balance, card.limit)}% used. The next statement closes{" "}
      {formatDate(statement)}.{" "}
      {amount > 0
        ? `Pay ${formatDollars(amount)} by ${formatDate(payBy)} to report ${TARGET_PERCENT}% or less.`
        : `This card is already at ${TARGET_PERCENT}% or less.`}
    </p>
  );
}

export default function PaymentTimingOptimizer() {
  const { rows, loading, error, fromFile, add, update, remove } = useCardRows();

  if (loading) return <LoadingPanel label="Loading your cards..." />;

  return (
    <div className="space-y-6">
      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Statement date and due date</h2>
        <p className={`mt-2 max-w-3xl ${BODY_CLASS}`}>
          Most card issuers report the balance from the day your statement
          closes. The due date comes later. Paying before the statement closes
          means a lower balance is usually what gets reported. Always make at
          least the minimum payment by the due date too.
        </p>
      </section>

      {error && (
        <ErrorPanel message="We could not load your cards. You can still enter them below." />
      )}

      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>When to pay each card</h2>
        <p className={`mt-1 ${BODY_CLASS}`}>
          {fromFile
            ? "Balances and limits come from the credit accounts on file. Add the statement date from your card app or last statement."
            : "Enter each card. The statement date is in your card app or on your last statement."}{" "}
          We aim for {LEAD_DAYS} days before it so the payment can post.
        </p>
        <ul className="mt-4 space-y-6">
          {rows.map((row, index) => (
            <li key={row.id}>
              <CardRowFields
                row={row}
                index={index}
                onChange={(change) => update(row.id, change)}
                onRemove={() => remove(row.id)}
              >
                <Field
                  label="Statement day (1 to 31)"
                  type="number"
                  min={1}
                  max={DAYS_MAX}
                  value={row.statementDay}
                  onChange={(statementDay) =>
                    update(row.id, { statementDay })
                  }
                />
              </CardRowFields>
              <Advice row={row} index={index} />
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={add}
          className={`mt-4 ${SECONDARY_BUTTON_CLASS}`}
        >
          Add a card
        </button>
      </section>
    </div>
  );
}
