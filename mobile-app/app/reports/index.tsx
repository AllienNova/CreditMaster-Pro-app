/**
 * Reports: PDF summaries built from what the server holds right now, and the
 * credit reports on file.
 */

import React, { useCallback, useEffect, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Button } from "../../src/components/Button";
import {
  EmptyNote,
  ErrorState,
  Heading,
  kit,
  LinkRow,
  LoadingState,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import {
  creditRepairApi,
  type CreditReportDetail,
} from "../../src/services/api/creditRepair";
import { formatCategory, formatDay } from "../../src/utils/coachMath";
import { PDF_REPORTS, type PdfReportType } from "../../src/utils/pdfReports";

const SUMMARIES: { type: PdfReportType; title: string; contents: string }[] = [
  {
    type: "credit",
    title: "Credit summary",
    contents: "Scores on file, score factors and your latest alerts",
  },
  {
    type: "financial",
    title: "Financial overview",
    contents: "Net worth, income and spending, budgets and debts",
  },
  {
    type: "trading",
    title: "Paper trading summary",
    contents: "Your practice account and its open positions",
  },
  {
    type: "tax",
    title: "Tax deductions",
    contents: "Deductions you recorded for this year",
  },
];

function reportSubtitle(report: CreditReportDetail): string {
  const day = formatDay(report.reportDate);
  return [
    day ? `Dated ${day}` : "No date",
    report.score ? `Score ${report.score}` : "No score",
  ].join(". ");
}

function PdfCard({
  title,
  contents,
  busy,
  disabled,
  onMake,
}: {
  title: string;
  contents: string;
  busy: boolean;
  disabled: boolean;
  onMake: () => void;
}) {
  return (
    <View style={kit.card}>
      <Text style={kit.strong}>{title}</Text>
      <Text style={kit.muted}>{contents}</Text>
      <Button
        title="Make PDF"
        accessibilityLabel={`Make ${title} PDF`}
        variant="outline"
        loading={busy}
        disabled={disabled}
        onPress={onMake}
      />
    </View>
  );
}

export default function ReportsScreen() {
  const router = useRouter();
  const [making, setMaking] = useState<PdfReportType | null>(null);
  const [reports, setReports] = useState<CreditReportDetail[] | null>(null);
  const [failed, setFailed] = useState(false);

  const loadReports = useCallback(async () => {
    setFailed(false);
    setReports(null);
    const res = await creditRepairApi.getReports();
    if (res.success && res.data) setReports(res.data.reports);
    else setFailed(true);
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const makePdf = async (type: PdfReportType, title: string) => {
    setMaking(type);
    try {
      const html = await PDF_REPORTS[type]();
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: `Share ${title}`,
        });
      } else {
        Alert.alert(
          "Sharing is not available",
          "This device cannot save or share the PDF.",
        );
      }
    } catch (error) {
      Alert.alert(
        "No PDF was made",
        error instanceof Error ? error.message : "Something went wrong.",
      );
    } finally {
      setMaking(null);
    }
  };

  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title="Reports" />
      <ScrollView contentContainerStyle={kit.content}>
        <Heading>Make a PDF</Heading>
        <Text style={kit.muted}>
          Each PDF is made from your latest saved data. You choose where to save
          or send it.
        </Text>
        {SUMMARIES.map(({ type, title, contents }) => (
          <PdfCard
            key={type}
            title={title}
            contents={contents}
            busy={making === type}
            disabled={making !== null}
            onMake={() => void makePdf(type, title)}
          />
        ))}

        <Heading>Your credit reports</Heading>
        {failed ? (
          <ErrorState
            message="Your credit reports could not be loaded."
            onRetry={() => void loadReports()}
          />
        ) : !reports ? (
          <LoadingState label="Loading your credit reports" />
        ) : reports.length === 0 ? (
          <EmptyNote
            title="No credit reports on file"
            message="Fynvita cannot get reports from the bureaus yet. Reports are free at annualcreditreport.com."
          />
        ) : (
          reports.map((report) => (
            <LinkRow
              key={report.id}
              title={
                report.bureau
                  ? `${formatCategory(report.bureau)} report`
                  : "Credit report"
              }
              subtitle={reportSubtitle(report)}
              onPress={() => router.push(`/reports/${report.id}`)}
            />
          ))
        )}

        <Heading>More</Heading>
        <LinkRow
          icon="git-compare-outline"
          title="Compare bureau scores"
          onPress={() => router.push("/reports/comparison")}
        />
        <LinkRow
          icon="cloud-upload-outline"
          title="Store a credit report file"
          onPress={() => router.push("/reports/upload")}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
