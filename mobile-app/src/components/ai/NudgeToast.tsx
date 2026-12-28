/** An AI nudge the user can accept, put off or dismiss. */

import React from "react";
import { Text, View } from "react-native";
import { Button } from "../Button";
import { kit } from "../ScreenKit";

interface Nudge {
  id: string;
  title: string;
  message: string;
  actionLabel?: string;
}

interface NudgeToastProps {
  nudge: Nudge;
  onAccept: () => void;
  onDismiss: () => void;
  onSnooze?: () => void;
  onAction?: () => void;
}

export function NudgeToast({
  nudge,
  onAccept,
  onDismiss,
  onSnooze,
  onAction,
}: NudgeToastProps) {
  return (
    <View style={kit.card} accessibilityLiveRegion="polite">
      <Text style={kit.strong}>{nudge.title}</Text>
      <Text style={kit.body}>{nudge.message}</Text>
      <View style={kit.chips}>
        {nudge.actionLabel && onAction ? (
          <Button title={nudge.actionLabel} onPress={onAction} />
        ) : null}
        <Button title="Got it" onPress={onAccept} />
        {onSnooze ? (
          <Button title="Snooze" variant="outline" onPress={onSnooze} />
        ) : null}
        <Button title="Dismiss" variant="outline" onPress={onDismiss} />
      </View>
    </View>
  );
}
