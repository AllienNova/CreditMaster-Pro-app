/** Works out what a credit builder loan costs, from the terms on an offer. */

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

const EMPTY_OFFER = { payment: "", months: "", fees: "", returned: "" };

function Result({ paid, cost }: { paid: number; cost: number }) {
  return (
    <div role="status" className="mt-6">
      <p className="text-lg font-semibold text-gray-900 dark:text-white">
        {cost >= 0
          ? `This loan would cost you ${formatDollars(cost)}.`
          : "You would get back more than you pay. Check the figures."}
      </p>
      <p className={`mt-1 ${BODY_CLASS}`}>
        You would pay {formatDollars(paid)} in all, based on the terms you
        entered.
      </p>
    </div>
  );
}

export default function LoanCostCalculator() {
  const [offer, setOffer] = useState(EMPTY_OFFER);
  const set = (field: keyof typeof EMPTY_OFFER) => (value: string) =>
    setOffer({ ...offer, [field]: value });

  const payment = parseAmount(offer.payment);
  const months = parseAmount(offer.months);
  const returned = parseAmount(offer.returned);
  const paid =
    payment && months
      ? payment * months + (parseAmount(offer.fees) ?? 0)
      : null;

  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>What would this loan cost?</h2>
      <p className={`mt-1 ${BODY_CLASS}`}>
        Copy the terms from an offer you are looking at.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Monthly payment ($)" type="number" min={0} value={offer.payment} onChange={set("payment")} />
        <Field label="Number of months" type="number" min={1} value={offer.months} onChange={set("months")} />
        <Field label="Total fees ($)" type="number" min={0} value={offer.fees} onChange={set("fees")} hint="Leave blank if there are none." />
        <Field label="Amount you get back at the end ($)" type="number" min={0} value={offer.returned} onChange={set("returned")} />
      </div>
      {paid !== null && returned !== null && (
        <Result paid={paid} cost={paid - returned} />
      )}
    </section>
  );
}
