/** Checks a secured card's deposit, fee and limit, from the reader's figures. */

"use client";

import { useState } from "react";
import {
  BODY_CLASS,
  Field,
  formatDollars,
  HEADING_CLASS,
  PANEL_CLASS,
  parseAmount,
} from "@/components/credit/ScreenParts";

const EMPTY_CARD = { deposit: "", limit: "", fee: "", spend: "" };

export default function SecuredCardCalculator() {
  const [card, setCard] = useState(EMPTY_CARD);
  const set = (field: keyof typeof EMPTY_CARD) => (value: string) =>
    setCard({ ...card, [field]: value });

  const deposit = parseAmount(card.deposit);
  const limit = parseAmount(card.limit);
  const spend = parseAmount(card.spend);

  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Check a card before you apply</h2>
      <p className={`mt-1 ${BODY_CLASS}`}>
        Copy the terms from an offer you are looking at.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Deposit ($)" type="number" min={0} value={card.deposit} onChange={set("deposit")} />
        <Field label="Credit limit ($)" type="number" min={1} value={card.limit} onChange={set("limit")} />
        <Field label="Annual fee ($)" type="number" min={0} value={card.fee} onChange={set("fee")} hint="Leave blank if there is none." />
        <Field label="What you plan to charge each month ($)" type="number" min={0} value={card.spend} onChange={set("spend")} />
      </div>
      <div role="status" className="mt-6 space-y-1 text-gray-900 dark:text-white">
        {deposit !== null && (
          <p>
            You would need {formatDollars(deposit + (parseAmount(card.fee) ?? 0))}{" "}
            to start: the deposit plus the first annual fee.
          </p>
        )}
        {limit !== null && limit > 0 && spend !== null && (
          <p>
            Your balance would be {Math.round((spend / limit) * 100)}% of the
            limit before you pay it off.
          </p>
        )}
      </div>
    </section>
  );
}
