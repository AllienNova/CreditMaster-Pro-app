"use client";

/**
 * Tax overview: an estimate from the figures typed on this page.
 *
 * The form starts empty because nothing stores a tax profile yet. The server
 * works everything out; this page only shows it.
 */

import { useState } from "react";
import Link from "next/link";
import Footer from "@/components/ui/Footer";
import type { EnteredFigures } from "@/lib/tax/entered-figures";
import { formatDay, formatMoney, formatRate } from "./_components/format";
import { CARD, HEADING, LINK, MUTED } from "./_components/styles";
import { describeFigures, TaxFiguresForm } from "./_components/TaxFiguresForm";
import { EstimateLimits, RequestError } from "./_components/TaxMessages";
import { useTaxRequest } from "./_components/useTaxRequest";

interface Opportunity {
  strategyCode: string;
  strategyName: string;
  recommendedAction: string;
  potentialTaxSavings: number;
  deadline?: string;
  steps: string[];
}

interface Analysis {
  taxYear: number;
  stateTaxTableYear: number;
  currentProjection: {
    taxableIncome: number;
    federalIncomeTax: number;
    stateIncomeTax: number;
    socialSecurityTax: number;
    medicareTax: number;
    additionalMedicareTax: number;
    totalTax: number;
    effectiveRate: number;
    federalMarginalRate: number;
    takeHomePay: number;
  };
  opportunities: Opportunity[];
  totalPotentialSavings: number;
  assetLocationScore: number | null;
}

const TOOLS = [
  {
    href: "/tax/scenarios",
    name: "Compare what-ifs",
    description: "See how a contribution or a gain would change your tax.",
  },
  {
    href: "/tax/calendar",
    name: "Payment dates",
    description: "When federal estimated tax is due.",
  },
  {
    href: "/tax/documents",
    name: "Tax documents",
    description: "Upload and check your W-2s and 1099s.",
  },
];

export default function TaxOverviewPage() {
  const [figures, setFigures] = useState<EnteredFigures | null>(null);
  const { data, error, isLoading, post } = useTaxRequest<{ data: Analysis }>();

  const runEstimate = (entered: EnteredFigures) => {
    setFigures(entered);
    void post("/api/tax/analyze", {
      ...entered,
      taxYear: new Date().getFullYear(),
    });
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            Tax estimate
          </h1>
          <p className={`mt-1 ${MUTED}`}>
            Enter a few figures to see roughly what you owe this year and where
            you still have room to lower it.
          </p>
        </div>

        <TaxFiguresForm
          title="Your figures"
          submitLabel="Estimate my tax"
          isLoading={isLoading}
          onSubmit={runEstimate}
        />

        {error && (
          <RequestError
            message={error}
            onRetry={figures ? () => runEstimate(figures) : undefined}
          />
        )}
        <div role="status" className="sr-only">
          {isLoading && "Working out your estimate"}
          {data && "Your estimate is ready"}
        </div>
        {data && figures && <Results analysis={data.data} figures={figures} />}

        <section aria-labelledby="tax-tools">
          <h2 id="tax-tools" className={HEADING}>
            More tax tools
          </h2>
          <ul className="mt-3 divide-y divide-gray-200 border-y border-gray-200 dark:divide-slate-700 dark:border-slate-700">
            {TOOLS.map(({ href, name, description }) => (
              <li key={href} className="py-3">
                <Link href={href} className={LINK}>
                  {name}
                </Link>
                <p className={MUTED}>{description}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <Footer />
    </div>
  );
}

function Results({
  analysis,
  figures,
}: {
  analysis: Analysis;
  figures: EnteredFigures;
}) {
  const { currentProjection: tax, taxYear, stateTaxTableYear } = analysis;
  const payroll =
    tax.socialSecurityTax + tax.medicareTax + tax.additionalMedicareTax;
  const rows = [
    ["Federal income tax", formatMoney(tax.federalIncomeTax)],
    [
      `State income tax (${stateTaxTableYear} rates)`,
      formatMoney(tax.stateIncomeTax),
    ],
    ["Social Security and Medicare", formatMoney(payroll)],
    ["Income taxed by the federal government", formatMoney(tax.taxableIncome)],
    ["Share of your income that goes to tax", formatRate(tax.effectiveRate)],
    ["Federal rate on your next dollar", formatRate(tax.federalMarginalRate)],
  ];

  return (
    <>
      <section aria-labelledby="estimate" className={CARD}>
        <h2 id="estimate" className={HEADING}>
          Your {taxYear} estimate
        </h2>
        <p className={`mt-1 ${MUTED}`}>
          Based on the figures you entered: {describeFigures(figures)}.
        </p>
        <dl className="mt-6 flex flex-wrap gap-x-12 gap-y-4 border-b border-gray-200 pb-6 dark:border-slate-700">
          <div>
            <dt className={MUTED}>Total tax</dt>
            <dd className="text-3xl font-bold text-gray-900 dark:text-white">
              {formatMoney(tax.totalTax)}
            </dd>
          </div>
          <div>
            <dt className={MUTED}>Income after tax</dt>
            <dd className="text-3xl font-bold text-gray-900 dark:text-white">
              {formatMoney(tax.takeHomePay)}
            </dd>
          </div>
        </dl>
        <dl>
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="flex justify-between gap-4 border-b border-gray-100 py-3 last:border-0 dark:border-slate-700"
            >
              <dt className={MUTED}>{label}</dt>
              <dd className="font-medium text-gray-900 dark:text-white">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <p className={`mt-2 ${MUTED}`}>
          Income after tax still includes money you put into retirement and
          health accounts.
        </p>
      </section>

      <Opportunities analysis={analysis} />

      {analysis.assetLocationScore !== null && (
        <p className={MUTED}>
          Asset location score: {analysis.assetLocationScore} out of 100, from
          the accounts on file.
        </p>
      )}

      <EstimateLimits taxYear={taxYear} stateTaxTableYear={stateTaxTableYear} />
    </>
  );
}

function Opportunities({ analysis }: { analysis: Analysis }) {
  const { opportunities, totalPotentialSavings } = analysis;
  return (
    <section aria-labelledby="opportunities" className={CARD}>
      <h2 id="opportunities" className={HEADING}>
        Room to lower your tax
      </h2>
      {opportunities.length === 0 ? (
        <p className={`mt-2 ${MUTED}`}>
          We found no unused contribution room from the figures you entered.
        </p>
      ) : (
        <>
          <p className={`mt-1 ${MUTED}`}>
            Using all of it would lower this year&apos;s tax by about{" "}
            {formatMoney(totalPotentialSavings)}. You would have to put the
            money in, and may pay tax when you take it out.
          </p>
          <ul className="mt-4 divide-y divide-gray-200 dark:divide-slate-700">
            {opportunities.map((item) => (
              <li key={item.strategyCode} className="py-4">
                <h3 className="font-medium text-gray-900 dark:text-white">
                  {item.recommendedAction}
                </h3>
                <p className={`mt-1 ${MUTED}`}>
                  {item.potentialTaxSavings > 0 &&
                    `About ${formatMoney(item.potentialTaxSavings)} less tax on its own. `}
                  {item.deadline && `Deadline: ${formatDay(item.deadline)}.`}
                </p>
                <details className="mt-2">
                  <summary
                    aria-label={`Steps: ${item.recommendedAction}`}
                    className={`cursor-pointer text-sm ${LINK}`}
                  >
                    Steps
                  </summary>
                  <ol className={`mt-2 list-decimal space-y-1 pl-5 ${MUTED}`}>
                    {item.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
