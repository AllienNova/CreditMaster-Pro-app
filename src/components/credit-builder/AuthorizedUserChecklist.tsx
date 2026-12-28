/** Things to confirm before becoming an authorized user. Not saved anywhere. */

"use client";

import { useState } from "react";
import {
  BODY_CLASS,
  HEADING_CLASS,
  PANEL_CLASS,
} from "@/components/credit/ScreenParts";

const CHECKS = [
  "The account has no late payments",
  "The balance stays low compared with the limit",
  "The card issuer reports authorized users to the credit bureaus",
  "We agreed whether I will use the card, and who pays",
  "I know how to be removed from the account",
] as const;

export default function AuthorizedUserChecklist() {
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());

  const toggle = (item: string) => {
    const next = new Set(checked);
    if (!next.delete(item)) next.add(item);
    setChecked(next);
  };

  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Before you are added</h2>
      <p role="status" className={`mt-1 ${BODY_CLASS}`}>
        {checked.size} of {CHECKS.length} confirmed. This list is not saved.
      </p>
      <ul className="mt-4">
        {CHECKS.map((item) => (
          <li key={item}>
            <label className="flex min-h-11 items-center gap-3 text-gray-900 dark:text-white">
              <input
                type="checkbox"
                checked={checked.has(item)}
                onChange={() => toggle(item)}
                className="h-5 w-5 shrink-0 accent-emerald-700"
              />
              {item}
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
