/**
 * Loans.
 *
 * This page used to list invented lenders with a match score and "pre-qualified"
 * badges, and its Apply buttons did nothing. No lender is connected and nothing
 * checks eligibility, so there are no offers to show. It now says that and links
 * to the loan tools that work on figures the reader types in.
 */
import type { Metadata } from "next";
import Link from "next/link";

import { CARD, HEADING, MUTED, PageHeading } from "@/components/marketplace/ui";

export const metadata: Metadata = {
  title: "Loans",
  description: "Compare loan terms you have been quoted.",
};

const TOOLS = [
  {
    href: "/marketplace/loans",
    title: "Compare loan quotes",
    body: "Enter an amount, rate and term to see the monthly payment and the total interest.",
  },
  {
    href: "/marketplace/consolidation",
    title: "Check a consolidation quote",
    body: "Compare one new loan with the debts you would pay off with it.",
  },
  {
    href: "/student-loans",
    title: "Student loans",
    body: "Look at repayment options for federal student loans.",
  },
] as const;

export default function LoanRecommendationsPage() {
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

      <PageHeading title="Loans">
        Tools for judging a loan offer you already have.
      </PageHeading>

      <section className={CARD}>
        <h2 className={HEADING}>No loan offers to show</h2>
        <p className={`mt-2 ${MUTED}`}>
          Fynvita is not connected to any lender. We cannot show offers, check
          whether you qualify or send an application. Ask lenders for quotes
          directly, then compare them here.
        </p>
      </section>

      <section aria-labelledby="loan-tools">
        <h2 id="loan-tools" className={HEADING}>
          What you can do here
        </h2>
        <ul className="mt-4 grid gap-4 md:grid-cols-3">
          {TOOLS.map((tool) => (
            <li key={tool.href} className={CARD}>
              <h3 className="font-semibold">
                <Link
                  href={tool.href}
                  className="text-emerald-700 underline dark:text-emerald-300"
                >
                  {tool.title}
                </Link>
              </h3>
              <p className={`mt-2 ${MUTED}`}>{tool.body}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
