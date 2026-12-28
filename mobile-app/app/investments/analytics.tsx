/**
 * Portfolio analytics: risk, concentration, correlation and a comparison with
 * equal shares. Each section loads and fails on its own.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import {
  Chip,
  EmptyNote,
  ErrorState,
  Heading,
  LoadingState,
  Meter,
  kit,
} from "../../src/components/ScreenKit";
import {
  portfolioAnalyticsApi as analyticsApi,
  type AnalyticsPeriod,
  type AnalyticsResult,
  type ConcentrationReport,
  type CorrelationReport,
  type EqualSharesReport,
  type RiskReport,
} from "../../src/services/api/portfolioAnalytics";
import { formatLabel, formatMoney } from "../../src/utils/money";

const PERIODS: ReadonlyArray<{ value: AnalyticsPeriod; label: string }> = [
  { value: "1M", label: "1 month" },
  { value: "3M", label: "3 months" },
  { value: "6M", label: "6 months" },
  { value: "1Y", label: "1 year" },
  { value: "3Y", label: "3 years" },
  { value: "5Y", label: "5 years" },
];
const NOT_AVAILABLE = "Not available";

const percent = (value: number, digits = 1) => `${value.toFixed(digits)}%`;
const dollars = (value: number) => formatMoney(value, 0);

type PortfolioState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "empty" }
  | { status: "ready"; portfolioId: string };

export default function AnalyticsScreen() {
  const [portfolio, setPortfolio] = useState<PortfolioState>({
    status: "loading",
  });
  const [period, setPeriod] = useState<AnalyticsPeriod>("1Y");

  const load = useCallback(async () => {
    setPortfolio({ status: "loading" });
    try {
      const id = await analyticsApi.getPortfolioId();
      setPortfolio(id ? { status: "ready", portfolioId: id } : { status: "empty" });
    } catch {
      setPortfolio({ status: "failed" });
    }
  }, []);

  const showEmpty = useCallback(() => setPortfolio({ status: "empty" }), []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title="Portfolio Analytics" />
      <ScrollView contentContainerStyle={kit.content}>
        {portfolio.status === "loading" && (
          <LoadingState label="Loading your portfolio" />
        )}
        {portfolio.status === "failed" && (
          <ErrorState
            message="Your portfolio could not be loaded."
            onRetry={() => void load()}
          />
        )}
        {portfolio.status === "empty" && (
          <EmptyNote
            title="No holdings yet"
            message="Add what you own to see its risk and how it is spread."
            actionTitle="Add a Holding"
            onAction={() => router.push("/investments/add-holding")}
          />
        )}
        {portfolio.status === "ready" && (
          <Reports
            portfolioId={portfolio.portfolioId}
            period={period}
            onPeriodChange={setPeriod}
            onEmpty={showEmpty}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Reports({
  portfolioId,
  period,
  onPeriodChange,
  onEmpty,
}: {
  portfolioId: string;
  period: AnalyticsPeriod;
  onPeriodChange: (period: AnalyticsPeriod) => void;
  onEmpty: () => void;
}) {
  const loadRisk = useCallback(
    () => analyticsApi.getRisk(portfolioId, period),
    [portfolioId, period],
  );
  const loadConcentration = useCallback(
    () => analyticsApi.getConcentration(portfolioId),
    [portfolioId],
  );
  const loadCorrelation = useCallback(
    () => analyticsApi.getCorrelation(portfolioId, period),
    [portfolioId, period],
  );
  const loadEqualShares = useCallback(
    () => analyticsApi.getEqualShares(portfolioId),
    [portfolioId],
  );

  return (
    <>
      <Text style={kit.muted}>Price history used</Text>
      <View style={kit.chips}>
        {PERIODS.map(({ value, label }) => (
          <Chip
            key={value}
            label={label}
            selected={value === period}
            onPress={() => onPeriodChange(value)}
          />
        ))}
      </View>
      <Section title="Risk" load={loadRisk} onEmpty={onEmpty}>
        {(risk) => <Risk risk={risk} />}
      </Section>
      <Section title="Concentration" load={loadConcentration} onEmpty={onEmpty}>
        {(report) => <Concentration report={report} />}
      </Section>
      <Section title="Correlation" load={loadCorrelation} onEmpty={onEmpty}>
        {(report) => <Correlation report={report} />}
      </Section>
      <Section title="Equal shares" load={loadEqualShares} onEmpty={onEmpty}>
        {(report) => <EqualShares report={report} />}
      </Section>
    </>
  );
}

function Section<T>({
  title,
  load,
  onEmpty,
  children,
}: {
  title: string;
  load: () => Promise<AnalyticsResult<T>>;
  onEmpty: () => void;
  children: (data: T) => React.ReactNode;
}) {
  const [result, setResult] = useState<AnalyticsResult<T> | null>(null);
  // A slow answer for the period chosen before must not replace this one.
  const latest = useRef(0);

  const run = useCallback(async () => {
    const request = ++latest.current;
    setResult(null);
    let next: AnalyticsResult<T>;
    try {
      next = await load();
    } catch {
      next = { status: "failed" };
    }
    if (request !== latest.current) return;
    if (next.status === "empty") onEmpty();
    else setResult(next);
  }, [load, onEmpty]);

  useEffect(() => {
    void run();
    return () => {
      latest.current += 1;
    };
  }, [run]);

  return (
    <View style={kit.card}>
      <Heading>{title}</Heading>
      {result === null && (
        <LoadingState label={`Loading ${title.toLowerCase()}`} />
      )}
      {result?.status === "failed" && (
        <ErrorState
          message={`${title} could not be loaded.`}
          onRetry={() => void run()}
        />
      )}
      {result?.status === "unavailable" && (
        <Text style={kit.muted}>{result.note}</Text>
      )}
      {result?.status === "ready" && children(result.data)}
    </View>
  );
}

function Row({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <View style={styles.item} accessible>
      <View style={kit.row}>
        <Text style={[kit.body, styles.label]}>{label}</Text>
        <Text style={[kit.strong, styles.value]}>{value}</Text>
      </View>
      {note ? <Text style={kit.muted}>{note}</Text> : null}
    </View>
  );
}

function Risk({ risk }: { risk: RiskReport }) {
  const { observedDays, riskFreeRate, benchmark } = risk.metadata;
  const ratio = (value: number | null) =>
    value === null ? NOT_AVAILABLE : value.toFixed(2);
  return (
    <>
      <Text style={kit.muted}>
        {`Worked out from ${observedDays} days of past prices. Past swings don't predict future ones.`}
      </Text>
      <Row
        label="Loss on a bad day"
        value={dollars(risk.valueAtRisk.var95)}
        note="About 1 day in 20 could lose this much or more."
      />
      <Row
        label="Average loss on those days"
        value={dollars(risk.conditionalVaR.cvar95)}
      />
      <Row
        label="Largest drop"
        value={percent(risk.maxDrawdown * 100)}
        note="From a high point to the low that followed."
      />
      <Row
        label="Volatility"
        value={percent(risk.volatility.annualized * 100)}
        note="How widely returns swing over a year."
      />
      <Row
        label="Beta"
        value={ratio(risk.beta)}
        note={`The percent the portfolio has tended to move when ${benchmark ?? "the market"} moves 1%.`}
      />
      <Row
        label="Sharpe ratio"
        value={ratio(risk.sharpeRatio)}
        note={`Yearly return above an assumed ${percent(riskFreeRate * 100, 0)} safe rate, for each unit of volatility.`}
      />
    </>
  );
}

function Concentration({ report }: { report: ConcentrationReport }) {
  const { largestHolding, numberOfHoldings, sectors } = report;
  return (
    <>
      <Row
        label={`Largest holding, ${largestHolding.symbol}`}
        value={percent(largestHolding.allocation)}
      />
      <Row
        label="Largest five"
        value={percent(report.top5Allocation)}
        note={`Of ${numberOfHoldings} ${numberOfHoldings === 1 ? "holding" : "holdings"}`}
      />
      {sectors.map(({ sector, allocation }) => {
        const name =
          sector === "unclassified" ? "Sector not known" : formatLabel(sector);
        return (
          <View key={sector} style={styles.item}>
            <Row label={name} value={percent(allocation)} />
            <Meter
              percent={allocation}
              label={`${name}, share of the portfolio`}
            />
          </View>
        );
      })}
    </>
  );
}

function Correlation({ report }: { report: CorrelationReport }) {
  const strongestFirst = [...report.correlations].sort(
    (a, b) => Math.abs(b.correlation) - Math.abs(a.correlation),
  );
  return (
    <>
      <Text style={kit.muted}>
        1 means two holdings have moved together, 0 means no link, and -1 means
        they moved in opposite directions.
      </Text>
      {strongestFirst.map((pair) => (
        <Row
          key={`${pair.symbol1}-${pair.symbol2}`}
          label={`${pair.symbol1} and ${pair.symbol2}`}
          value={pair.correlation.toFixed(2)}
        />
      ))}
    </>
  );
}

function EqualShares({ report }: { report: EqualSharesReport }) {
  return (
    <>
      <Text style={kit.muted}>
        {`Split equally, each holding would be ${percent(report.equalAllocation)} of the portfolio. This is a comparison, not a suggestion to trade.`}
      </Text>
      {report.holdings.map((holding) => (
        <Row
          key={holding.symbol}
          label={holding.symbol}
          value={percent(holding.allocation)}
          note={`${dollars(holding.value)}, ${differenceText(holding.differenceValue)}`}
        />
      ))}
    </>
  );
}

function differenceText(difference: number): string {
  if (Math.round(difference) === 0) return "equal to the others";
  return `${dollars(Math.abs(difference))} ${difference > 0 ? "above" : "below"} an equal share`;
}

const styles = StyleSheet.create({
  item: { gap: 4 },
  label: { flex: 1 },
  value: { flexShrink: 0 },
});
