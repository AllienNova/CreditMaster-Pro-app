/**
 * Debt consolidation offers, from GET /api/affiliate/offers?category=loan.
 *
 * That route returns no offers today because no lending partner is connected
 * (loan-matcher.ts getLoanProducts), and this page says so.
 */

"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  EmptyCard,
  LoadError,
  LoadingCards,
  PageHeading,
  SECONDARY,
} from "@/components/marketplace/ui";

/** Mirrors MoneyLionProductTerms in src/lib/affiliate/types.ts:37. */
interface ProductTerms {
  apr?: { min: number; max: number; type: "fixed" | "variable" };
  loanAmount?: { min: number; max: number };
  term?: { min: number; max: number; unit: "months" | "years" };
  annualFee?: number;
}

/** Mirrors MoneyLionProduct in src/lib/affiliate/types.ts:22. */
interface Product {
  productId: string;
  name: string;
  partner: string;
  description?: string;
  terms?: ProductTerms;
  clickUrl?: string;
  featured?: boolean;
}

/** Mirrors LoanRecommendation in src/lib/affiliate/loan-matcher.ts:22. */
interface LoanRecommendation {
  product: Product;
  loanType: string;
  eligible: boolean;
  highlights?: string[];
  estimatedMonthlyPayment?: number;
}

const LOAN_TYPES = [
  { value: "all", label: "All options" },
  { value: "personal", label: "Personal loan" },
  { value: "debt_consolidation", label: "Debt consolidation" },
] as const;

const formatCurrency = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);

function formatApr(terms?: ProductTerms): string {
  if (!terms?.apr) return "";
  const { min, max, type } = terms.apr;
  const range = min === max ? `${min}%` : `${min}% – ${max}%`;
  return type ? `${range} ${type}` : range;
}

function formatAmount(terms?: ProductTerms): string {
  if (!terms?.loanAmount) return "";
  return `${formatCurrency(terms.loanAmount.min)} – ${formatCurrency(terms.loanAmount.max)}`;
}

function formatTerm(terms?: ProductTerms): string {
  if (!terms?.term) return "";
  const { min, max, unit } = terms.term;
  return min === max ? `${min} ${unit}` : `${min}–${max} ${unit}`;
}

export default function ConsolidationPage() {
  const [offers, setOffers] = useState<LoanRecommendation[]>([]);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query =
        typeFilter === "all"
          ? "category=loan"
          : `category=loan&subType=${encodeURIComponent(typeFilter)}`;
      const res = await fetch(`/api/affiliate/offers?${query}`);
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setOffers([]);
        setError(
          "We could not load consolidation options. Please try again.",
        );
      } else {
        setOffers(
          Array.isArray(json?.data?.loans)
            ? (json.data.loans as LoanRecommendation[])
            : [],
        );
      }
    } catch {
      setOffers([]);
      setError("We could not reach the offers service.");
    }
    setLoading(false);
  }, [typeFilter]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-8">
      <PageHeading title="Debt consolidation">
        One loan that replaces several debts. It costs less only if its rate
        and fees are lower than what you pay now.
      </PageHeading>

      {error && (
        <LoadError
          title="Consolidation options are unavailable"
          message={error}
          onRetry={load}
        />
      )}

      <div role="group" aria-label="Loan type" className="flex flex-wrap gap-2">
        {LOAN_TYPES.map((type) => (
          <button
            key={type.value}
            type="button"
            aria-pressed={typeFilter === type.value}
            onClick={() => setTypeFilter(type.value)}
            className={`px-4 py-2 rounded-lg text-sm ${
              typeFilter === type.value
                ? "bg-emerald-600 text-white"
                : "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-200"
            }`}
          >
            {type.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingCards label="Loading offers" />
      ) : offers.length === 0 ? (
        !error && (
          <EmptyCard title="No consolidation offers available">
            <p className="mb-3">
              Fynvita is not connected to a lending partner yet, so there are
              no rates to compare.
            </p>
            <Link href="/marketplace/calculators" className={SECONDARY}>
              Compare payoff costs yourself
            </Link>
          </EmptyCard>
        )
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {offers.map((offer) => (
            <div
              key={offer.product.productId}
              className="bg-white dark:bg-slate-800 rounded-xl p-6 border border-gray-200 dark:border-slate-700"
            >
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <h2 className="font-semibold text-gray-900 dark:text-white">
                    {offer.product.name}
                  </h2>
                  <p className="text-sm text-gray-500 dark:text-slate-400">
                    {offer.product.partner}
                  </p>
                </div>
                {offer.product.featured && (
                  <span className="px-2 py-0.5 text-xs rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                    Featured
                  </span>
                )}
              </div>

              <dl className="grid grid-cols-2 gap-3 text-sm mb-3">
                {formatApr(offer.product.terms) && (
                  <div>
                    <dt className="text-gray-500 dark:text-slate-400">APR</dt>
                    <dd className="font-medium text-gray-900 dark:text-white">
                      {formatApr(offer.product.terms)}
                    </dd>
                  </div>
                )}
                {formatAmount(offer.product.terms) && (
                  <div>
                    <dt className="text-gray-500 dark:text-slate-400">Amount</dt>
                    <dd className="font-medium text-gray-900 dark:text-white">
                      {formatAmount(offer.product.terms)}
                    </dd>
                  </div>
                )}
                {formatTerm(offer.product.terms) && (
                  <div>
                    <dt className="text-gray-500 dark:text-slate-400">Term</dt>
                    <dd className="font-medium text-gray-900 dark:text-white">
                      {formatTerm(offer.product.terms)}
                    </dd>
                  </div>
                )}
                {typeof offer.estimatedMonthlyPayment === "number" && (
                  <div>
                    <dt className="text-gray-500 dark:text-slate-400">
                      Est. monthly
                    </dt>
                    <dd className="font-medium text-gray-900 dark:text-white">
                      {formatCurrency(offer.estimatedMonthlyPayment)}
                    </dd>
                  </div>
                )}
              </dl>

              {(offer.highlights ?? []).length > 0 && (
                <ul className="text-sm text-gray-600 dark:text-slate-300 space-y-1">
                  {(offer.highlights ?? []).map((highlight) => (
                    <li key={highlight}>{highlight}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
