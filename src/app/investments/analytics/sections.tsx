"use client";

import { useCallback, type ReactNode } from "react";
import { HeatmapComponent } from "@/components/charts";
import {
  LoadError,
  LoadingPanel,
  formatUsd,
} from "@/components/financial/LoadStates";
import { useLoad } from "@/components/financial/useLoad";
import type {
  ConcentrationReport,
  CorrelationMatrix,
  EqualWeightComparison,
  RiskMetrics,
  TimeHorizon,
} from "@/lib/investments/types/advanced-analytics.types";
import { loadReport, sectorName, type Report } from "./reports";

const NOT_AVAILABLE = "Not available";
const MUTED = "text-sm text-gray-600 dark:text-slate-300";
const STRONG = "font-semibold text-gray-900 dark:text-white";

const percent = (value: number, digits = 1) => `${value.toFixed(digits)}%`;
const fractionAsPercent = (value: number) => percent(value * 100);

function Panel({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl bg-white p-6 shadow dark:bg-slate-800">
      <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
        {title}
      </h2>
      {intro && <p className={`mt-1 ${MUTED}`}>{intro}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

function Figure({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div>
      <dt className={MUTED}>{label}</dt>
      <dd className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">
        {value}
      </dd>
      <dd className={`mt-1 ${MUTED}`}>{note}</dd>
    </div>
  );
}

/** Loads one report and draws it, its note, or a retry of just that report. */
function ReportSection<T>({
  title,
  load,
  children,
}: {
  title: string;
  load: () => Promise<Report<T>>;
  children: (data: T) => ReactNode;
}) {
  const { data: report, loading, failed, reload } = useLoad(load);

  if (loading) return <LoadingPanel label={`Loading ${title.toLowerCase()}`} />;
  if (failed || !report) {
    return (
      <LoadError
        message={`${title} could not be loaded.`}
        onRetry={() => void reload()}
      />
    );
  }
  if (report.status === "unavailable") {
    return (
      <Panel title={title}>
        <p className={MUTED}>{report.note}</p>
      </Panel>
    );
  }
  return <>{children(report.data)}</>;
}

export function RiskSection({
  portfolioId,
  timeHorizon,
}: {
  portfolioId: string;
  timeHorizon: TimeHorizon;
}) {
  const load = useCallback(
    () => loadReport<RiskMetrics>("risk", portfolioId, timeHorizon),
    [portfolioId, timeHorizon],
  );
  return (
    <ReportSection title="Risk" load={load}>
      {(risk) => <RiskFigures risk={risk} />}
    </ReportSection>
  );
}

function RiskFigures({ risk }: { risk: RiskMetrics }) {
  const { observedDays, riskFreeRate } = risk.metadata;
  const benchmark = risk.metadata.benchmark ?? "the market";
  return (
    <Panel
      title="Risk"
      intro={`Worked out from ${observedDays} days of past prices at today's share counts. Past swings don't predict future ones.`}
    >
      <dl className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <Figure
          label="Loss on a bad day"
          value={formatUsd(risk.valueAtRisk.var95)}
          note="About 1 day in 20 could lose this much or more."
        />
        <Figure
          label="Average loss on those days"
          value={formatUsd(risk.conditionalVaR.cvar95)}
          note="The mean of the worst 1 in 20 days."
        />
        <Figure
          label="Largest drop"
          value={fractionAsPercent(risk.maxDrawdown)}
          note="From a high point to the low that followed."
        />
        <Figure
          label="Volatility"
          value={fractionAsPercent(risk.volatility.annualized)}
          note="How widely returns swing over a year."
        />
        <Figure
          label="Beta"
          value={risk.beta === null ? NOT_AVAILABLE : risk.beta.toFixed(2)}
          note={`When ${benchmark} moves 1%, the portfolio has tended to move this many percent.`}
        />
        <Figure
          label="Sharpe ratio"
          value={
            risk.sharpeRatio === null
              ? NOT_AVAILABLE
              : risk.sharpeRatio.toFixed(2)
          }
          note={`Yearly return above an assumed ${percent(riskFreeRate * 100, 0)} safe rate, for each unit of volatility.`}
        />
      </dl>
    </Panel>
  );
}

export function ConcentrationSection({
  report,
}: {
  report: Report<ConcentrationReport>;
}) {
  if (report.status === "unavailable") {
    return (
      <Panel title="Concentration">
        <p className={MUTED}>{report.note}</p>
      </Panel>
    );
  }
  const { data } = report;
  return (
    <Panel
      title="Concentration"
      intro="How much of the portfolio depends on a few holdings or sectors."
    >
      <dl className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        <Figure
          label="Largest holding"
          value={percent(data.largestHolding.allocation)}
          note={data.largestHolding.symbol}
        />
        <Figure
          label="Largest five"
          value={percent(data.top5Allocation)}
          note={`Of ${data.numberOfHoldings} ${data.numberOfHoldings === 1 ? "holding" : "holdings"}`}
        />
        <Figure
          label="Sectors"
          value={String(data.numberOfSectors)}
          note="Holdings with no known sector aren't counted."
        />
      </dl>
      <h3 className={`mt-8 mb-3 ${STRONG}`}>Value by sector</h3>
      <ul className="space-y-3">
        {data.sectors.map((sector) => (
          <li key={sector.sector}>
            <div className="flex justify-between gap-4 text-sm">
              <span className="text-gray-900 dark:text-white">
                {sectorName(sector.sector)}
              </span>
              <span className={STRONG}>{percent(sector.allocation)}</span>
            </div>
            <div
              aria-hidden="true"
              className="mt-1 h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-slate-700"
            >
              <div
                className="h-full bg-emerald-600"
                style={{ width: `${sector.allocation}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function CorrelationSection({
  portfolioId,
  timeHorizon,
}: {
  portfolioId: string;
  timeHorizon: TimeHorizon;
}) {
  const load = useCallback(
    () => loadReport<CorrelationMatrix>("correlation", portfolioId, timeHorizon),
    [portfolioId, timeHorizon],
  );
  return (
    <ReportSection title="Correlation" load={load}>
      {(correlation) => <CorrelationTable correlation={correlation} />}
    </ReportSection>
  );
}

function CorrelationTable({ correlation }: { correlation: CorrelationMatrix }) {
  const { correlations, highlyCorrelatedPairs } = correlation;
  const symbols = [
    ...new Set(correlations.flatMap((c) => [c.symbol1, c.symbol2])),
  ].sort();

  // The API lists each pair once. Correlation is symmetric, and any holding
  // correlates 1 with itself, so the other half of the matrix is known.
  const cells = [
    ...symbols.map((symbol) => ({ x: symbol, y: symbol, value: 1 })),
    ...correlations.flatMap((c) => [
      { x: c.symbol1, y: c.symbol2, value: c.correlation },
      { x: c.symbol2, y: c.symbol1, value: c.correlation },
    ]),
  ];

  return (
    <Panel
      title="Correlation"
      intro="1 means two holdings have moved together, 0 means no link, and -1 means they moved in opposite directions."
    >
      <HeatmapComponent
        data={cells}
        xLabels={symbols}
        yLabels={symbols}
        height={0}
        cellSize={48}
        colorScale="green"
        ariaLabel="Correlation between each pair of holdings"
      />
      {highlyCorrelatedPairs.length > 0 && (
        <>
          <h3 className={`mt-6 mb-3 ${STRONG}`}>Strongly linked pairs</h3>
          <ul className="space-y-2 text-sm">
            {highlyCorrelatedPairs.map((pair) => (
              <li
                key={`${pair.symbol1}-${pair.symbol2}`}
                className="flex justify-between gap-4 text-gray-900 dark:text-white"
              >
                <span>
                  {pair.symbol1} and {pair.symbol2}
                </span>
                <span className="font-semibold">
                  {pair.correlation.toFixed(2)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

export function EqualSharesSection({ portfolioId }: { portfolioId: string }) {
  const load = useCallback(
    () => loadReport<EqualWeightComparison>("rebalance", portfolioId),
    [portfolioId],
  );
  return (
    <ReportSection title="Compared with equal shares" load={load}>
      {(comparison) => <EqualSharesTable comparison={comparison} />}
    </ReportSection>
  );
}

function EqualSharesTable({
  comparison,
}: {
  comparison: EqualWeightComparison;
}) {
  const cell = "py-3 pl-4 text-right";
  return (
    <Panel
      title="Compared with equal shares"
      intro={`Split equally, each holding would be ${percent(comparison.equalAllocation)} of the portfolio. This is a comparison, not a suggestion to trade.`}
    >
      <div
        className="overflow-x-auto"
        role="region"
        aria-label="Holdings compared with equal shares"
        tabIndex={0}
      >
        <table className="w-full text-sm text-gray-900 dark:text-white">
          <thead className={MUTED}>
            <tr className="border-b border-gray-200 dark:border-slate-700">
              <th scope="col" className="py-3 text-left font-medium">
                Holding
              </th>
              <th scope="col" className={`${cell} font-medium`}>
                Value
              </th>
              <th scope="col" className={`${cell} font-medium`}>
                Share
              </th>
              <th scope="col" className={`${cell} font-medium`}>
                Above or below equal
              </th>
            </tr>
          </thead>
          <tbody>
            {comparison.holdings.map((holding) => (
              <tr
                key={holding.symbol}
                className="border-b border-gray-100 last:border-0 dark:border-slate-700"
              >
                <th scope="row" className="py-3 text-left font-semibold">
                  {holding.symbol}
                </th>
                <td className={cell}>{formatUsd(holding.value)}</td>
                <td className={cell}>{percent(holding.allocation)}</td>
                <td className={cell}>{differenceText(holding.differenceValue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function differenceText(dollars: number): string {
  if (Math.round(dollars) === 0) return "Equal";
  return `${formatUsd(Math.abs(dollars))} ${dollars > 0 ? "above" : "below"}`;
}
