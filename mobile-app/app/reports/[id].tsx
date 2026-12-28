/**
 * Credit report detail (GET /credit-repair/reports/[id]): bureau, score and
 * date. Uploaded reports are not read into accounts, inquiries or public
 * records, so a count of 0 means "not available", never "none on your report".
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from "react-native";
import { useLocalSearchParams, router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../../src/components/Button";
import {
  EmptyNote,
  ErrorState,
  LoadingState,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { lightTheme as theme } from "../../src/constants/theme";
import { Card } from "../../src/components/Card";
import { creditRepairApi } from "../../src/services/api/creditRepair";
import type {
  CreditReportDetail,
  ReportBureau,
} from "../../src/services/api/creditRepair";

const BUREAU_COLORS: Record<ReportBureau, string> = {
  experian: "#0066CC",
  equifax: "#CC0000",
  transunion: "#00AA00",
};

type IoniconName = React.ComponentProps<typeof Ionicons>["name"];

// Prefer the calendar date embedded in the ISO string so a UTC-midnight report
// date is not shifted to the previous day in negative-offset timezones; fall back
// to a parsed date, and to "" when the value is unusable (the screen then hides
// the date line rather than showing an invented one).
function formatReportDate(iso: string): string {
  if (!iso) return "";
  const datePart = iso.split("T")[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return datePart;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().split("T")[0];
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function ReportSection({
  title,
  icon,
  count,
  emptyText,
  emptyTestID,
}: {
  title: string;
  icon: IoniconName;
  count: number;
  emptyText: string;
  emptyTestID: string;
}) {
  return (
    <Card style={styles.section}>
      <View style={styles.sectionHeader}>
        <Ionicons name={icon} size={20} color={theme.colors.primaryDark} />
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {title}
        </Text>
        {count > 0 ? <Text style={styles.count}>{count}</Text> : null}
      </View>
      {count === 0 ? (
        <View style={styles.sectionEmpty} testID={emptyTestID}>
          <Text style={styles.sectionEmptyText}>{emptyText}</Text>
        </View>
      ) : null}
    </Card>
  );
}

export default function ReportDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [report, setReport] = useState<CreditReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchReport = useCallback(async () => {
    if (!id) {
      setReport(null);
      setError("This credit report could not be found.");
      return;
    }
    try {
      const res = await creditRepairApi.getReport(id);
      if (res.success && res.data) {
        setReport(res.data.report);
        setError(null);
      } else {
        setError(res.error?.message ?? "Unable to load this credit report.");
      }
    } catch {
      setError("Unable to load this credit report.");
    }
  }, [id]);

  const load = useCallback(async () => {
    setLoading(true);
    await fetchReport();
    setLoading(false);
  }, [fetchReport]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchReport();
    setRefreshing(false);
  }, [fetchReport]);

  if (!report) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        <ScreenHeader title="Credit Report" />
        <View style={styles.centered}>
          {loading ? (
            <LoadingState
              label="Loading credit report..."
              testID="report-loading"
            />
          ) : error ? (
            <ErrorState message={error} onRetry={load} testID="report-error" />
          ) : (
            <View testID="report-empty">
              <EmptyNote title="This credit report is unavailable." />
            </View>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const reportDate = formatReportDate(report.reportDate);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Credit Report" />
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {error ? (
          <ErrorState
            message="This report could not be updated. These are the last details loaded."
            onRetry={load}
          />
        ) : null}

        {/* Score card — real bureau / score / date */}
        <Card
          style={[
            styles.scoreCard,
            report.bureau
              ? {
                  borderLeftWidth: 4,
                  borderLeftColor: BUREAU_COLORS[report.bureau],
                }
              : null,
          ]}
        >
          <Text style={styles.bureauName}>
            {report.bureau ? capitalize(report.bureau) : "Unknown bureau"}
          </Text>
          <Text style={styles.scoreValue}>
            {report.score ? report.score : "Not available"}
          </Text>
          <Text style={styles.scoreLabel}>
            Credit score
          </Text>
          {reportDate ? (
            <Text style={styles.reportDate}>Report Date: {reportDate}</Text>
          ) : null}
        </Card>

        <Text style={styles.note}>
          Fynvita does not read the details out of a report. Check the report
          itself for these.
        </Text>
        <ReportSection
          title="Accounts"
          icon="card-outline"
          count={report.accountsCount}
          emptyText="Not available. Check your report."
          emptyTestID="report-accounts-empty"
        />
        <ReportSection
          title="Negative Items"
          icon="warning-outline"
          count={report.negativeItemsCount}
          emptyText="Not available. Check your report."
          emptyTestID="report-negative-empty"
        />
        <ReportSection
          title="Inquiries"
          icon="search-outline"
          count={report.inquiriesCount}
          emptyText="Not available. Check your report."
          emptyTestID="report-inquiries-empty"
        />
        <ReportSection
          title="Public Records"
          icon="document-text-outline"
          count={report.publicRecordsCount}
          emptyText="Not available. Check your report."
          emptyTestID="report-public-records-empty"
        />

        <View style={styles.actions}>
          <Button
            title="Compare bureau scores"
            onPress={() => router.push("/reports/comparison")}
          />
          <Button
            title="Draft a dispute letter"
            variant="outline"
            onPress={() => router.push("/dispute/create")}
          />
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scrollView: { flex: 1, padding: theme.spacing.lg },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: theme.spacing.xl,
  },
  scoreCard: { alignItems: "center", marginBottom: theme.spacing.md },
  bureauName: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  scoreValue: {
    fontSize: 48,
    fontWeight: "700",
    color: theme.colors.text,
    marginVertical: 8,
  },
  scoreLabel: { fontSize: 14, color: theme.colors.textSecondary },
  reportDate: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 8,
  },
  section: { marginBottom: theme.spacing.sm },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.text,
    flex: 1,
  },
  count: { fontSize: 14, fontWeight: "600", color: theme.colors.text },
  note: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
  },
  sectionEmpty: {
    marginTop: theme.spacing.md,
    paddingTop: theme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  sectionEmptyText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  actions: { marginTop: theme.spacing.md, gap: theme.spacing.sm },
});
