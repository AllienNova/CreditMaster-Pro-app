/**
 * Credit cards.
 *
 * This page used to list invented cards ("Fynvita Cash Rewards") with a match
 * percentage and an Apply button that did nothing. No issuer is connected, so
 * there is nothing to recommend. It now says so and explains what to compare.
 */
import type { Metadata } from "next";
import Link from "next/link";

import {
  CARD,
  HEADING,
  MUTED,
  PageHeading,
  PRIMARY,
} from "@/components/marketplace/ui";

export const metadata: Metadata = {
  title: "Credit cards",
  description: "What to compare before you apply for a credit card.",
};

const CHECKS = [
  {
    title: "The purchase APR",
    body: "This is what you pay on any balance you carry past the due date. It matters more than rewards if you do not pay in full each month.",
  },
  {
    title: "The fees",
    body: "Look for the annual fee, balance transfer fee, late fee and foreign transaction fee in the card's rates and fees table.",
  },
  {
    title: "When an introductory rate ends",
    body: "Note the end date and the rate that applies after it.",
  },
  {
    title: "How the application is checked",
    body: "Ask whether the issuer offers prequalification with a soft check. A full application usually means a hard inquiry on your credit report.",
  },
] as const;

export default function CreditCardRecommendationsPage() {
  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb">
        <Link
          href="/recommendations"
          className="text-sm text-emerald-700 underline dark:text-emerald-300"
        >
          Back to recommendations
        </Link>
      </nav>

      <PageHeading title="Credit cards">
        What to compare before you apply.
      </PageHeading>

      <section className={CARD}>
        <h2 className={HEADING}>No card offers to show</h2>
        <p className={`mt-2 ${MUTED}`}>
          Fynvita is not connected to any card issuer. We cannot match you to a
          card, check whether you qualify or send an application.
        </p>
        <Link href="/credit-builder/secured-card" className={`mt-4 ${PRIMARY}`}>
          Read about secured cards
        </Link>
      </section>

      <section aria-labelledby="card-checks" className={CARD}>
        <h2 id="card-checks" className={HEADING}>
          Check these four things
        </h2>
        <dl className="mt-4 space-y-4">
          {CHECKS.map((check) => (
            <div key={check.title}>
              <dt className="font-medium text-gray-900 dark:text-white">
                {check.title}
              </dt>
              <dd className={`mt-1 ${MUTED}`}>{check.body}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
