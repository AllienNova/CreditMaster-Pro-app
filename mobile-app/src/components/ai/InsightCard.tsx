/** One insight. Its priority is written out, not only coloured. */

import React from "react";
import { Text, View } from "react-native";
import { Button } from "../Button";
import { kit } from "../ScreenKit";

interface Insight {
  id: string;
  priority: "high" | "medium" | "low";
  title: string;
  description: string;
  actionLabel?: string;
  potentialImpact?: string;
}

interface InsightCardProps {
  insight: Insight;
  onAction?: () => void;
  onDismiss?: () => void;
}

const PRIORITY = {
  high: "High priority",
  medium: "Medium priority",
  low: "Low priority",
} as const;

export function InsightCard({
  insight,
  onAction,
  onDismiss,
}: InsightCardProps) {
  return (
    <View style={kit.card}>
      <Text style={kit.strong}>{insight.title}</Text>
      <Text style={kit.muted}>{PRIORITY[insight.priority]}</Text>
      <Text style={kit.body}>{insight.description}</Text>
      {insight.potentialImpact ? (
        <Text style={kit.muted}>{insight.potentialImpact}</Text>
      ) : null}
      {insight.actionLabel && onAction ? (
        <Button title={insight.actionLabel} onPress={onAction} />
      ) : null}
      {onDismiss ? (
        <Button
          title="Dismiss"
          accessibilityLabel={`Dismiss ${insight.title}`}
          variant="outline"
          onPress={onDismiss}
        />
      ) : null}
    </View>
  );
}
