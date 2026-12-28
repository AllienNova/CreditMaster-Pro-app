/**
 * Financial vitality: the score, insights and predictions the server works out
 * from the caller's linked data. An unknown score is shown as unknown.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card } from "../../src/components/Card";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { EmptyNotice } from "../../src/components/financial/EmptyNotice";
import { lightTheme as theme } from "../../src/constants/theme";
import {
  vitalityApi,
  type VitalityData,
  type PredictionTrend,
  type VitalityTrend,
} from "../../src/services/api/financial";
import { formatMoney } from "../../src/utils/money";

const TITLE = "Financial vitality";
const LOAD_FAILED = "We could not load your score and insights.";

const SCORE_TREND: Record<VitalityTrend, string | null> = {
  improving: "Up over the last two weeks",
  declining: "Down over the last two weeks",
  stable: null,
};

const PREDICTED: Record<PredictionTrend, string> = {
  up: "Higher than now",
  down: "Lower than now",
  stable: "About the same as now",
};

function ScoreCard({ data }: { data: VitalityData }) {
  if (data.score === null) {
    return (
      <Card style={styles.card}>
        <EmptyNotice
          testID="vitality-no-score"
          title="Not enough data yet"
          message="The score uses your linked accounts, budgets, credit score and investments."
          actionLabel="Link an account"
          onAction={() => router.push("/financial/accounts")}
        />
      </Card>
    );
  }
  const trend = SCORE_TREND[data.trend];
  return (
    <Card style={styles.card}>
      <Text style={styles.score}>{data.score}/100</Text>
      {trend ? <Text style={styles.trend}>{trend}</Text> : null}
      <Text style={styles.note}>
        Calculated only from the areas we have your data for. This is not a
        credit score.
      </Text>
    </Card>
  );
}

function Insights({ insights }: Pick<VitalityData, "insights">) {
  return (
    <Card style={styles.card}>
      <Text style={styles.heading} accessibilityRole="header">
        Insights
      </Text>
      <Text style={styles.note}>
        {insights.length > 0
          ? "Generated from your linked accounts. Check anything important before acting on it."
          : "No insights yet. They appear once there are transactions to review."}
      </Text>
      {insights.map((insight) => (
        <View key={insight.id} style={styles.row}>
          <Text style={styles.rowTitle}>{insight.title}</Text>
          <Text style={styles.body}>{insight.description}</Text>
        </View>
      ))}
    </Card>
  );
}

function Predictions({ predictions }: Pick<VitalityData, "predictions">) {
  if (predictions.length === 0) return null;
  return (
    <Card style={styles.card}>
      <Text style={styles.heading} accessibilityRole="header">
        What may come next
      </Text>
      <Text style={styles.note}>Estimates from your past transactions</Text>
      {predictions.map(({ metric, currentValue, trend }) => (
        <View key={metric} style={styles.row}>
          <Text style={styles.rowTitle}>{metric}</Text>
          <Text style={styles.body}>
            Now: {formatMoney(currentValue)}. {PREDICTED[trend]}.
          </Text>
        </View>
      ))}
    </Card>
  );
}

export default function VitalityScreen() {
  const [data, setData] = useState<VitalityData | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const res = await vitalityApi
      .get()
      .catch(() => ({ success: false as const, data: undefined }));
    setData(res.success && res.data ? res.data : null);
    setFailed(!res.success || !res.data);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (failed) {
    return (
      <ScreenError
        title={TITLE}
        message={LOAD_FAILED}
        onRetry={load}
        testID="vitality-error"
      />
    );
  }
  if (!data) {
    return (
      <ScreenLoading
        title={TITLE}
        message="Loading your score..."
        testID="vitality-loading"
      />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title={TITLE} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Text style={styles.intro}>
          One score for the parts of your finances you have connected.
        </Text>
        <ScoreCard data={data} />
        <Insights insights={data.insights} />
        <Predictions predictions={data.predictions} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingTop: 0 },
  intro: {
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
  },
  card: { marginBottom: theme.spacing.md },
  score: {
    fontSize: 44,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  trend: {
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  heading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  note: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.textSecondary,
  },
  row: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing.md,
    marginTop: theme.spacing.md,
  },
  rowTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  body: {
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
    color: theme.colors.text,
  },
});
