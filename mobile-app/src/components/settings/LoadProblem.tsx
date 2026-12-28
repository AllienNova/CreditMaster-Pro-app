/** One section that could not load: what failed, and a way to try again. */
import React from "react";
import { Text } from "react-native";
import { Button } from "../Button";
import { Card } from "../Card";
import { useTheme } from "../../hooks/useTheme";

export interface LoadProblemProps {
  message: string;
  onRetry: () => void;
}

export function LoadProblem({ message, onRetry }: LoadProblemProps) {
  const { colors, fontSize, spacing } = useTheme();
  return (
    <Card>
      <Text
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={{
          color: colors.text,
          fontSize: fontSize.sm,
          textAlign: "center",
          marginBottom: spacing.md,
        }}
      >
        {message}
      </Text>
      <Button title="Try again" variant="outline" onPress={onRetry} />
    </Card>
  );
}
