/**
 * Where the person's scores are and what to work on. A credit score goal
 * cannot be saved: goals are stored as money amounts.
 */

import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, type Href } from "expo-router";
import { lightTheme as theme } from "../../src/constants/theme";
import { LineChart } from "../../src/components/charts";
import {
  Body,
  bureauName,
  EmptyPanel,
  ErrorPanel,
  Fact,
  LinkRow,
  LoadingPanel,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { useCreditStore } from "../../src/store/creditStore";
import {
  creditBuilderRecommendationsApi,
  type CreditBuilderAction,
} from "../../src/services/api/credit";

const SCORE_HISTORY_MONTHS = 6;
const SCORE_MIN = 300;
const SCORE_MAX = 850;
const CHART_PADDING = 20;

/** Where each kind of action can be worked on. */
const ACTION_ROUTES: Record<CreditBuilderAction["category"], Href> = {
  payment: "/credit-builder/payments",
  utilization: "/credit-builder/utilization",
  age: "/credit-builder/age",
  mix: "/credit-builder/mix",
};

/** In UTC, so a reading dated the 1st is not labelled as the month before. */
const monthLabel = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
};

const signed = (value: number): string =>
  `${value > 0 ? "+" : ""}${Math.round(value)}`;

function ScoreTrend({
  points,
}: {
  points: { value: number; label: string }[];
}) {
  if (points.length === 0) {
    return <Body>No score history yet, so there is no trend to show.</Body>;
  }
  if (points.length === 1) {
    return <Body>One reading so far. There is no change to measure yet.</Body>;
  }
  const values = points.map((point) => point.value);
  const gain = values[values.length - 1] - values[0];
  return (
    <>
      <LineChart
        data={points}
        height={160}
        color={theme.colors.primary}
        showDots
        showLabels
        minValue={Math.max(SCORE_MIN, Math.min(...values) - CHART_PADDING)}
        maxValue={Math.min(SCORE_MAX, Math.max(...values) + CHART_PADDING)}
      />
      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text testID="trend-gain" style={styles.statValue}>
            {signed(gain)}
          </Text>
          <Text style={styles.statLabel}>
            {`Change over ${points.length} readings`}
          </Text>
        </View>
        <View style={styles.stat}>
          <Text testID="trend-avg" style={styles.statValue}>
            {signed(gain / (points.length - 1))}
          </Text>
          <Text style={styles.statLabel}>Average per reading</Text>
        </View>
      </View>
    </>
  );
}

function ScoresNow() {
  const { scores, scoreError, isLoadingScores, fetchScores } = useCreditStore();
  if (scores.length > 0) {
    return (
      <Section title="Your scores now">
        {scores.map((score) => (
          <Fact
            key={score.bureau}
            label={bureauName(score.bureau)}
            value={String(score.score)}
          />
        ))}
      </Section>
    );
  }
  if (scoreError) {
    return (
      <ErrorPanel
        message="We could not load your credit score."
        onRetry={() => void fetchScores()}
      />
    );
  }
  if (isLoadingScores) return <LoadingPanel message="Loading your scores..." />;
  return (
    <EmptyPanel
      title="We do not have a score for you yet"
      message="Once a bureau score is on your account it will show here."
      actionLabel="Open credit monitoring"
      onAction={() => router.push("/monitoring")}
    />
  );
}

export default function CreditGoalsScreen() {
  const [actions, setActions] = useState<CreditBuilderAction[] | null>(null);
  const [hasActionError, setHasActionError] = useState(false);
  const { scoreHistory, historyError, fetchScores, fetchScoreHistory } =
    useCreditStore();

  const loadActions = useCallback(async () => {
    setHasActionError(false);
    const response = await creditBuilderRecommendationsApi.getAll();
    if (response.success && response.data) {
      setActions(response.data.recommendations ?? []);
    } else {
      setHasActionError(true);
    }
  }, []);

  useEffect(() => {
    void fetchScores();
    void fetchScoreHistory(SCORE_HISTORY_MONTHS);
    void loadActions();
  }, [fetchScores, fetchScoreHistory, loadActions]);

  const points = (scoreHistory?.history ?? []).map((reading) => ({
    value: reading.score,
    label: monthLabel(reading.date),
  }));

  return (
    <Screen header={<ScreenHeader title="Credit goals" />}>
      <ScoresNow />
      {historyError ? (
        <ErrorPanel
          message="We could not load your score history."
          onRetry={() => void fetchScoreHistory(SCORE_HISTORY_MONTHS)}
        />
      ) : (
        <Section title="Score trend">
          <ScoreTrend points={points} />
        </Section>
      )}
      <Section title="Saving a goal is not available yet">
        <Body>
          We cannot store a credit goal or track your progress against one yet.
        </Body>
      </Section>
      {hasActionError ? (
        <ErrorPanel
          message="We could not load what to work on."
          onRetry={() => void loadActions()}
        />
      ) : null}
      {!hasActionError && !actions ? (
        <LoadingPanel message="Loading what to work on..." />
      ) : null}
      {!hasActionError && actions ? (
        <Section title="What to work on">
          {actions.length === 0 ? (
            <Body>Nothing is suggested for you right now.</Body>
          ) : (
            actions.map((action) => (
              <LinkRow
                key={action.id}
                title={action.title}
                onPress={() =>
                  router.push(
                    ACTION_ROUTES[action.category] ?? "/credit-builder",
                  )
                }
              />
            ))
          )}
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: "row", marginTop: 12 },
  stat: { flex: 1, alignItems: "center" },
  statValue: { fontSize: 22, fontWeight: "700", color: theme.colors.text },
  statLabel: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: "center",
  },
});
