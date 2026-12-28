/** Counts what is left to reach Public Service Loan Forgiveness. */

"use client";

import { useState } from "react";
import {
  BODY_CLASS,
  Field,
  HEADING_CLASS,
  PANEL_CLASS,
  parseAmount,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";

/** 34 CFR 685.219: the equivalent of 120 qualifying monthly payments. */
export const PSLF_PAYMENTS_REQUIRED = 120;

function Remaining({ made }: { made: number }) {
  const remaining = Math.max(0, PSLF_PAYMENTS_REQUIRED - made);
  return (
    <div role="status" className="mt-5">
      <p className="text-lg font-semibold text-gray-900 dark:text-white">
        {remaining === 0
          ? "That is enough qualifying payments to apply."
          : `${remaining} qualifying payment${remaining === 1 ? "" : "s"} to go`}
      </p>
      <p className={`mt-1 ${BODY_CLASS}`}>
        Based on the count you entered. Your official count comes from Federal
        Student Aid.
      </p>
    </div>
  );
}

export default function PSLFTracker() {
  const [count, setCount] = useState("");
  const made = parseAmount(count);
  const isWhole = made !== null && Number.isInteger(made);

  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Public Service Loan Forgiveness count</h2>
      <p className={`mt-2 ${BODY_CLASS}`}>
        The program can forgive what is left on a federal Direct Loan after the
        equivalent of {PSLF_PAYMENTS_REQUIRED} qualifying monthly payments.
      </p>
      <div className="mt-4 max-w-sm">
        <Field
          label="Qualifying payments made so far"
          type="number"
          min={0}
          value={count}
          onChange={setCount}
          hint="Find this in your account on studentaid.gov."
        />
      </div>
      {isWhole && <Remaining made={made} />}
      {made !== null && !isWhole && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          Enter a whole number of payments.
        </p>
      )}
      <h3 className={`mt-6 ${SUBHEADING_CLASS}`}>What counts</h3>
      <ul className={`mt-2 list-disc space-y-1 pl-5 ${BODY_CLASS}`}>
        <li>A Direct Loan, or other federal loans combined into one.</li>
        <li>Payments under a qualifying repayment plan.</li>
        <li>
          Full-time work for a qualifying employer, such as a government body or
          a 501(c)(3) nonprofit.
        </li>
      </ul>
      <a
        href="https://studentaid.gov/pslf/"
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-emerald-700 underline"
      >
        Check your employer on studentaid.gov (opens in a new tab)
      </a>
    </section>
  );
}
