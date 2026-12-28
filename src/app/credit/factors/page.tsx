/**
 * The credit factors this app can measure for the reader, from
 * GET /api/credit/factors, and the ones it cannot.
 *
 * There is no combined "factor score". Only some factors can be measured, so a
 * total out of 100 would mark down everyone for data we do not have.
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RecordedScore } from "@/components/credit/RecordedScore";
import {
  BODY_CLASS,
  EmptyPanel,
  ErrorPanel,
  HEADING_CLASS,
  LoadingPanel,
  PageHeader,
  PANEL_CLASS,
  SECONDARY_BUTTON_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";

const STATUS_LABELS = {
  excellent: "Excellent",
  good: "Good",
  fair: "Needs work",
  poor: "Poor",
  very_poor: "Very poor",
} as const;

type FactorStatus = keyof typeof STATUS_LABELS;

interface CreditFactor {
  id: string;
  name: string;
  status: FactorStatus;
  value?: string;
  description: string;
  recommendation?: string;
  percentImpact: number;
}

/** A factor with no source yet. `blockedBy` says what is missing. */
interface UnavailableFactor {
  id: string;
  name: string;
  percentImpact: number;
  blockedBy: string;
}

interface Factors {
  factors: CreditFactor[];
  unavailable: UnavailableFactor[];
}

const TOOL_LINKS: Record<string, string> = {
  payment_history: "/credit-builder/payments",
  credit_utilization: "/credit-builder/utilization",
  credit_age: "/credit-builder/age",
  credit_mix: "/credit-builder/mix",
  new_credit: "/credit-repair/inquiries",
};

const TIPS: Record<string, readonly string[]> = {
  payment_history: [
    "Set up autopay for at least the minimum",
    "Call the lender if you might miss a payment",
  ],
  credit_utilization: [
    "Keep card balances low compared with their limits",
    "Pay before the statement closes",
  ],
  credit_age: [
    "Keep old accounts open if they cost you nothing",
    "Open new accounts only when you need them",
  ],
  credit_mix: ["Do not open an account only to improve your mix"],
  new_credit: ["Space out applications for credit"],
};

const needsAttention = (factor: CreditFactor): boolean =>
  factor.status !== "excellent" && factor.status !== "good";

async function fetchFactors(): Promise<Factors> {
  const response = await fetch("/api/credit/factors");
  const body = (await response.json()) as {
    success?: boolean;
    error?: string;
    data?: Partial<Factors>;
  };
  if (!body.success) throw new Error(body.error ?? "Failed to fetch factors");
  return {
    factors: body.data?.factors ?? [],
    unavailable: body.data?.unavailable ?? [],
  };
}

function FactorDetails({ factor }: { factor: CreditFactor }) {
  const tips = TIPS[factor.id] ?? [];
  const tool = TOOL_LINKS[factor.id];
  return (
    <div className={`mt-4 space-y-3 ${BODY_CLASS}`}>
      <p>{factor.description}</p>
      {factor.recommendation && <p>{factor.recommendation}</p>}
      {tips.length > 0 && (
        <ul className="list-disc space-y-1 pl-5">
          {tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      )}
      {tool && (
        <Link href={tool} className={SECONDARY_BUTTON_CLASS}>
          Work on this
        </Link>
      )}
    </div>
  );
}

function FactorCard({ factor }: { factor: CreditFactor }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={PANEL_CLASS}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-h-11 w-full items-center justify-between gap-4 text-left"
        >
          <span>
            <span className={`block ${SUBHEADING_CLASS}`}>{factor.name}</span>
            {factor.value && (
              <span className={`block ${BODY_CLASS}`}>{factor.value}</span>
            )}
          </span>
          <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-slate-200">
            {STATUS_LABELS[factor.status]}
          </span>
        </button>
      </h3>
      <p className={BODY_CLASS}>
        About {factor.percentImpact}% of a typical score
      </p>
      {open && <FactorDetails factor={factor} />}
    </li>
  );
}

function UnavailablePanel({ factors }: { factors: UnavailableFactor[] }) {
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>Not yet available</h2>
      <p className={`mt-1 ${BODY_CLASS}`}>
        These affect your score, but we cannot measure them for you yet.
      </p>
      <ul className="mt-3 divide-y divide-gray-200 dark:divide-slate-700">
        {factors.map((factor) => (
          <li key={factor.id} className="py-3">
            <p className="font-medium text-gray-900 dark:text-white">
              {factor.name}
            </p>
            <p className={BODY_CLASS}>
              About {factor.percentImpact}% of a typical score.{" "}
              {factor.blockedBy}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MeasuredFactors({ factors }: { factors: CreditFactor[] }) {
  const weak = factors.filter(needsAttention).length;
  return (
    <section>
      <h2 className={HEADING_CLASS}>What we can measure</h2>
      {weak > 0 && (
        <p className={`mt-1 ${BODY_CLASS}`}>
          {weak} {weak === 1 ? "factor needs" : "factors need"} attention
        </p>
      )}
      <ul className="mt-4 space-y-4">
        {factors.map((factor) => (
          <FactorCard key={factor.id} factor={factor} />
        ))}
      </ul>
    </section>
  );
}

export default function CreditFactorsPage() {
  const [data, setData] = useState<Factors | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await fetchFactors());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch factors");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Credit factors">
        What goes into a credit score, and what your own accounts show.
      </PageHeader>
      <div className="space-y-8">
        <RecordedScore />
        {error && <ErrorPanel message={error} onRetry={load} />}
        {!error && !data && <LoadingPanel label="Loading your factors..." />}
        {!error && data && (
          <>
            {data.factors.length > 0 ? (
              <MeasuredFactors factors={data.factors} />
            ) : (
              <EmptyPanel
                title="No factor data available"
                actions={[
                  { href: "/financial/accounts", label: "Go to accounts" },
                ]}
              >
                We measure these from the accounts you have added.
              </EmptyPanel>
            )}
            {data.unavailable.length > 0 && (
              <UnavailablePanel factors={data.unavailable} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
