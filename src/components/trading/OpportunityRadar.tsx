"use client";

/**
 * Instrument rankings from the last ranking run.
 *
 * GET /api/trading/ise answers `rankings` at the top level and is empty until a
 * run has happened. It carries no trade direction, confidence or cooldown, so
 * none is shown.
 */

import { useState } from "react";
import {
  EmptyPanel,
  LoadError,
  LoadingPanel,
} from "@/components/financial/LoadStates";
import { fetchJson, useLoad } from "@/components/financial/useLoad";
import type { InstrumentRanking } from "@/lib/trading/ise/types";

const BREAKDOWN = [
  ["liquidity", "Liquidity"],
  ["pcttFitness", "Trendline fit"],
  ["opportunity", "Momentum"],
  ["realizedEdge", "Past results"],
  ["userFit", "Fit with your settings"],
] as const;

const MUTED = "text-sm text-gray-600 dark:text-slate-300";

function outOf100(score: number): string {
  return `${Math.round(score * 100)}/100`;
}

async function loadRankings(): Promise<InstrumentRanking[]> {
  const body = await fetchJson<{ rankings?: InstrumentRanking[] }>(
    "/api/trading/ise?action=rankings",
  );
  return body.rankings ?? [];
}

export function OpportunityRadar() {
  const { data, loading, failed, reload } = useLoad(loadRankings);
  const [openSymbol, setOpenSymbol] = useState<string | null>(null);

  if (loading) return <LoadingPanel label="Loading rankings" />;
  if (failed) {
    return (
      <LoadError
        message="We could not load the rankings."
        onRetry={() => void reload()}
      />
    );
  }
  if (!data || data.length === 0) {
    return (
      <EmptyPanel title="No rankings yet">
        <p className={MUTED}>Rankings appear here after a ranking run.</p>
      </EmptyPanel>
    );
  }

  return (
    <section className="bg-white dark:bg-slate-800 rounded-xl shadow p-6">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">
        Instrument rankings
      </h2>
      <p className={`${MUTED} mb-4`}>
        Scores sort instruments by set rules. They are not advice to trade.
      </p>
      <ol className="divide-y divide-gray-200 dark:divide-slate-700">
        {data.map((ranking) => {
          const open = openSymbol === ranking.symbol;
          return (
            <li key={ranking.id} className="py-3">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenSymbol(open ? null : ranking.symbol)}
                className="w-full flex items-center justify-between gap-4 text-left text-gray-900 dark:text-white"
              >
                <span>
                  {ranking.rank}. {ranking.symbol}
                  <span className={`${MUTED} ml-2`}>{ranking.assetClass}</span>
                </span>
                <span className="font-semibold">{outOf100(ranking.score)}</span>
              </button>
              {open && (
                <dl className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {BREAKDOWN.map(([key, label]) => (
                    <div key={key}>
                      <dt className={MUTED}>{label}</dt>
                      <dd className="font-medium text-gray-900 dark:text-white">
                        {outOf100(ranking.scoreBreakdown[key])}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export default OpportunityRadar;
