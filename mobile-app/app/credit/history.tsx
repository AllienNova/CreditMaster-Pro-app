/** The scores recorded for one bureau over time. */

import React, { useCallback, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { LineChart } from "../../src/components/charts/LineChart";
import {
  bureauName,
  ChoiceGroup,
  EmptyPanel,
  ErrorPanel,
  Fact,
  formatDate,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { useScreenLoad } from "../../src/components/credit/useScreenLoad";
import type { CreditScoreHistory } from "../../src/services/api/types";
import { useCreditStore } from "../../src/store/creditStore";

const RANGES = [
  { value: "3", label: "3 months" },
  { value: "6", label: "6 months" },
  { value: "12", label: "1 year" },
  { value: "24", label: "2 years" },
] as const;

type Range = (typeof RANGES)[number]["value"];

const CHART_HEIGHT = 200;
const SCORES_LISTED = 12;

function describeChange(change: number): string {
  if (change === 0) return "No change";
  return `${change > 0 ? "Up" : "Down"} ${Math.abs(change)}`;
}

function HistoryDetail({ history }: { history: CreditScoreHistory }) {
  const points = history.history;
  const latest = points[points.length - 1];
  const isSeries = points.length > 1;
  const summary = `From ${points[0].score} on ${formatDate(points[0].date)} to ${latest.score} on ${formatDate(latest.date)}`;

  return (
    <>
      <Section
        title={latest.bureau ? bureauName(latest.bureau) : "Your scores"}
      >
        <Fact label="Latest score" value={String(latest.score)} />
        {isSeries ? (
          <>
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Line chart. ${summary}.`}
            >
              <LineChart
                height={CHART_HEIGHT}
                showDots
                data={points.map((point) => ({
                  label: formatDate(point.date),
                  value: point.score,
                }))}
              />
            </View>
            <Fact
              label="Change in this period"
              value={describeChange(latest.score - points[0].score)}
            />
            <Fact label="Highest" value={String(history.highestScore)} />
            <Fact label="Lowest" value={String(history.lowestScore)} />
            <Fact
              label="Average"
              value={String(Math.round(history.averageScore))}
            />
          </>
        ) : (
          <Note>One score is recorded so far. A chart needs two.</Note>
        )}
      </Section>
      <Section title="Latest scores">
        {[...points]
          .reverse()
          .slice(0, SCORES_LISTED)
          .map((point, index) => (
            <Fact
              key={`${point.date}-${index}`}
              label={formatDate(point.date) || "Date not recorded"}
              value={String(point.score)}
            />
          ))}
      </Section>
    </>
  );
}

export default function HistoryScreen() {
  const [range, setRange] = useState<Range>("6");
  const {
    scores,
    scoreHistory,
    isLoadingScores,
    scoreError,
    historyError,
    fetchScores,
    fetchScoreHistory,
  } = useCreditStore();
  const load = useCallback(
    () => Promise.all([fetchScores(), fetchScoreHistory(Number(range))]),
    [fetchScores, fetchScoreHistory, range],
  );
  const { hasLoaded, isRefreshing, refresh } = useScreenLoad(load);

  const error = scoreError ?? historyError;
  const isLoading = !hasLoaded || isLoadingScores;
  const isEmpty = !error && !scoreHistory && !isLoading;
  return (
    <Screen
      header={<ScreenHeader title="Score history" />}
      refreshing={isRefreshing}
      onRefresh={() => void refresh()}
    >
      <ChoiceGroup
        label="Period"
        options={RANGES}
        value={range}
        onChange={setRange}
      />
      {error ? (
        <ErrorPanel message={error} onRetry={() => void refresh()} />
      ) : null}
      {!error && !scoreHistory && isLoading ? (
        <View testID="history-loading">
          <LoadingPanel message="Loading your history..." />
        </View>
      ) : null}
      {isEmpty && scores.length > 0 ? (
        <EmptyPanel
          title="No scores in this period"
          message="Try a longer period."
        />
      ) : null}
      {isEmpty && scores.length === 0 ? (
        <EmptyPanel
          title="No score yet"
          message="Your history starts with the first score we receive from a bureau."
          actionLabel="See bureau connections"
          onAction={() => router.push("/monitoring/bureaus")}
        />
      ) : null}
      {!error && scoreHistory ? <HistoryDetail history={scoreHistory} /> : null}
    </Screen>
  );
}
