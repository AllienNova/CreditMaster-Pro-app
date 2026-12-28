/** Who has checked the person's credit, from the inquiries on their report. */

import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import {
  Body,
  bureauName,
  EmptyPanel,
  ErrorPanel,
  Fact,
  formatDate,
  LinkRow,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import {
  creditRepairApi,
  type CreditInquiry,
  type InquiryType,
} from "../../src/services/api/creditRepair";

const TYPE_LABELS: Record<InquiryType, string> = {
  hard: "Hard",
  soft: "Soft",
  unknown: "Not stated",
};

function InquiryCard({ inquiry }: { inquiry: CreditInquiry }) {
  return (
    <Section title={inquiry.creditor || "Company not named"}>
      <Fact label="Type" value={TYPE_LABELS[inquiry.inquiryType]} />
      <Fact
        label="Date"
        value={formatDate(inquiry.inquiryDate) || "Not recorded"}
      />
      {inquiry.bureau ? (
        <Fact label="Bureau" value={bureauName(inquiry.bureau)} />
      ) : null}
      {inquiry.isDisputed ? <Note>You have disputed this one.</Note> : null}
      {inquiry.isOlderThanTwoYears ? (
        <Note>
          More than two years old. Bureaus usually keep a hard inquiry for two
          years, so ask why it is still there.
        </Note>
      ) : null}
    </Section>
  );
}

export default function InquiriesScreen() {
  const [inquiries, setInquiries] = useState<CreditInquiry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const response = await creditRepairApi.getInquiries();
    if (response.success && response.data) {
      setInquiries(response.data.inquiries);
    } else {
      setError(response.error?.message ?? "We could not load your inquiries.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  };

  const hardCount = (inquiries ?? []).filter(
    (inquiry) => inquiry.inquiryType === "hard",
  ).length;

  return (
    <Screen
      header={<ScreenHeader title="Credit inquiries" />}
      refreshing={isRefreshing}
      onRefresh={() => void refresh()}
    >
      {error ? (
        <View testID="credit-repair-inquiries-error">
          <ErrorPanel message={error} onRetry={() => void load()} />
        </View>
      ) : null}
      {!error && !inquiries ? (
        <View testID="credit-repair-inquiries-loading">
          <LoadingPanel message="Loading your inquiries..." />
        </View>
      ) : null}
      {!error && inquiries?.length === 0 ? (
        <View testID="credit-repair-inquiries-empty">
          <EmptyPanel
            title="No inquiries found"
            message="None are recorded on the reports on your account."
            actionLabel="See your credit reports"
            onAction={() => router.push("/reports")}
          />
        </View>
      ) : null}
      {!error && inquiries && inquiries.length > 0 ? (
        <>
          <Section title="Summary">
            <Fact label="Total Inquiries" value={String(inquiries.length)} />
            <Fact label="Hard inquiries" value={String(hardCount)} />
          </Section>
          {inquiries.map((inquiry) => (
            <InquiryCard key={inquiry.id} inquiry={inquiry} />
          ))}
        </>
      ) : null}
      <Section title="What you can dispute">
        <Body>
          You can dispute an inquiry you did not agree to. One you did agree to
          stays until it ages off your report.
        </Body>
        <LinkRow
          title="Start a dispute"
          detail="For an inquiry you do not recognize"
          onPress={() => router.push("/dispute/create")}
        />
      </Section>
    </Screen>
  );
}
