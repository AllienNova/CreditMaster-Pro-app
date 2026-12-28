/** One dispute: what it says, when it was mailed, and what came of it. */

import React, { useEffect, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Button } from "../../src/components/Button";
import {
  Body,
  bureauName,
  ErrorPanel,
  Fact,
  formatDate,
  LoadingPanel,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import {
  DISPUTE_OUTCOME_LABELS,
  DISPUTE_STATUS_LABELS,
  readableType,
} from "../../src/components/disputes/disputeLabels";
import { lightTheme as theme } from "../../src/constants/theme";
import { useDisputeStore } from "../../src/store/disputeStore";
import type { Dispute } from "../../src/services/api/types";

/** The record may lack a bureau even though its type requires one. */
const bureauOf = (dispute: Dispute, fallback: string): string =>
  dispute.bureau ? bureauName(dispute.bureau) : fallback;

function Timeline({ dispute }: { dispute: Dispute }) {
  const events = [
    {
      date: dispute.createdAt,
      title: "Dispute Created",
      description: "You created this dispute",
    },
    {
      date: dispute.sentAt,
      title: "Marked as Mailed",
      description: `You marked the letter to ${bureauOf(dispute, "the bureau")} as mailed`,
    },
    {
      date: dispute.resolvedAt,
      title: "Resolved",
      description: dispute.outcome
        ? DISPUTE_OUTCOME_LABELS[dispute.outcome]
        : "No outcome was recorded",
    },
  ].filter((event) => Boolean(event.date));
  return (
    <Section title="Timeline">
      {events.map((event) => (
        <View key={event.title} style={styles.event}>
          <Text style={styles.eventTitle}>{event.title}</Text>
          <Text style={styles.eventText}>{event.description}</Text>
          <Text style={styles.eventText}>{formatDate(event.date)}</Text>
        </View>
      ))}
    </Section>
  );
}

export default function DisputeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    currentDispute,
    isLoading,
    isSending,
    error,
    fetchDisputeById,
    sendDispute,
  } = useDisputeStore();
  const [showLetter, setShowLetter] = useState(false);

  useEffect(() => {
    if (id) void fetchDisputeById(id);
  }, [id, fetchDisputeById]);

  const header = <ScreenHeader title="Dispute" />;
  if (isLoading) {
    return (
      <Screen header={header}>
        <View testID="loading-indicator">
          <LoadingPanel message="Loading the dispute..." />
        </View>
      </Screen>
    );
  }

  // Only the dispute this screen asked for: after a failed read the store
  // still holds the one opened before. A failed action keeps the screen.
  const dispute = currentDispute?.id === id ? currentDispute : null;
  if (!dispute) {
    return (
      <Screen header={header}>
        <ErrorPanel
          message={error || "Dispute not found"}
          onRetry={id ? () => void fetchDisputeById(id) : undefined}
        />
      </Screen>
    );
  }

  // Fynvita mails nothing: marking a dispute as mailed records that the user did.
  const markMailed = () => {
    Alert.alert(
      "Mark as mailed?",
      `Do this once you have mailed the letter to ${bureauOf(dispute, "the bureau")}. Fynvita does not mail letters.`,
      [
        { text: "Not yet", style: "cancel" },
        {
          text: "Mark as Mailed",
          onPress: async () => {
            if (!(await sendDispute(dispute.id))) {
              Alert.alert(
                "Not marked as mailed",
                "We couldn't update the dispute. Check your connection and try again.",
              );
            }
          },
        },
      ],
    );
  };

  return (
    <Screen header={header}>
      <Section
        title={
          dispute.creditorName || readableType(dispute.itemType) || "Dispute"
        }
      >
        <Fact
          label="Status"
          value={DISPUTE_STATUS_LABELS[dispute.status] ?? "Not known"}
        />
        <Fact label="Bureau" value={bureauOf(dispute, "Not recorded")} />
        {dispute.itemType ? (
          <Fact label="Type" value={readableType(dispute.itemType)} />
        ) : null}
      </Section>
      <Section title="Dispute reason">
        <Body>{dispute.disputeReason || "No reason was recorded."}</Body>
      </Section>
      <Timeline dispute={dispute} />
      {dispute.responseDetails ? (
        <Section title="What the bureau said">
          <Body>{dispute.responseDetails}</Body>
        </Section>
      ) : null}
      {dispute.status === "draft" ? (
        <Button
          title="Mark as Mailed"
          onPress={markMailed}
          loading={isSending}
        />
      ) : null}
      {dispute.letterContent ? (
        <Button
          title={showLetter ? "Hide letter" : "View letter"}
          variant="outline"
          onPress={() => setShowLetter((isShown) => !isShown)}
        />
      ) : null}
      {showLetter && dispute.letterContent ? (
        <View testID="letter-content">
          <Section title="Your letter">
            <Text selectable style={styles.letter}>
              {dispute.letterContent}
            </Text>
          </Section>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  event: { paddingVertical: 8 },
  eventTitle: { fontSize: 15, fontWeight: "600", color: theme.colors.text },
  eventText: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.textSecondary,
  },
  letter: { fontSize: 15, lineHeight: 22, color: theme.colors.text },
});
