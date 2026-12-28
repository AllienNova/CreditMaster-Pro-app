/**
 * What a money screen says when there is nothing to show: why, and the one
 * thing that would change it.
 */

import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { lightTheme as theme } from "../../constants/theme";

const MIN_TARGET = 44;

interface EmptyNoticeProps {
  title?: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}

export function EmptyNotice({
  title,
  message,
  actionLabel,
  onAction,
  testID,
}: EmptyNoticeProps): React.ReactElement {
  return (
    <View style={styles.container} testID={testID}>
      {title ? (
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      <Text style={styles.message}>{message}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onAction}
          style={styles.action}
        >
          <Text style={styles.actionText}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingVertical: theme.spacing.lg, alignItems: "center" },
  title: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
    textAlign: "center",
    marginBottom: theme.spacing.sm,
  },
  message: {
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
    color: theme.colors.textSecondary,
    textAlign: "center",
  },
  action: {
    minHeight: MIN_TARGET,
    justifyContent: "center",
    paddingHorizontal: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  actionText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.primaryDark,
  },
});
