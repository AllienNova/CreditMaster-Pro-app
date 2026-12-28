/** One coaching topic, with a button to start it or read it again. */

import React from "react";
import { Text, View } from "react-native";
import { Button } from "../Button";
import { kit, LinkRow, type IconName } from "../ScreenKit";

type CoachingTopic =
  | "budgeting"
  | "saving"
  | "investing"
  | "debt"
  | "credit"
  | "mindset";

interface CoachingSession {
  id: string;
  topic: CoachingTopic;
  title: string;
  summary: string;
  steps?: string[];
  duration?: string;
  completed?: boolean;
}

interface CoachingCardProps {
  session: CoachingSession;
  onStart?: () => void;
  onContinue?: () => void;
  compact?: boolean;
}

const TOPICS: Record<CoachingTopic, { icon: IconName; label: string }> = {
  budgeting: { icon: "calculator-outline", label: "Budgeting" },
  saving: { icon: "wallet-outline", label: "Saving" },
  investing: { icon: "trending-up-outline", label: "Investing" },
  debt: { icon: "card-outline", label: "Debt" },
  credit: { icon: "analytics-outline", label: "Credit" },
  mindset: { icon: "bulb-outline", label: "Money habits" },
};

export function CoachingCard({
  session,
  onStart,
  onContinue,
  compact = false,
}: CoachingCardProps) {
  const { icon, label } = TOPICS[session.topic];
  const details = [
    label,
    session.duration,
    session.completed ? "Completed" : null,
  ]
    .filter(Boolean)
    .join(". ");
  // A finished session opens again when the caller gives no separate handler.
  const open = (session.completed ? onContinue : undefined) ?? onStart;

  if (compact) {
    return (
      <LinkRow
        icon={icon}
        title={session.title}
        subtitle={details}
        onPress={() => open?.()}
      />
    );
  }

  return (
    <View style={kit.card}>
      <Text style={kit.strong}>{session.title}</Text>
      <Text style={kit.muted}>{details}</Text>
      <Text style={kit.body}>{session.summary}</Text>
      {(session.steps ?? []).map((step, index) => (
        <Text key={step} style={kit.body}>{`${index + 1}. ${step}`}</Text>
      ))}
      {open ? (
        <Button
          title={session.completed ? "Review session" : "Start session"}
          onPress={open}
        />
      ) : null}
    </View>
  );
}
