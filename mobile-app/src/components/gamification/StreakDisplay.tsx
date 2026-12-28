/** Current daily streak, its XP multiplier and the longest streak. */

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { lightTheme as theme } from "../../constants/theme";
import { kit } from "../ScreenKit";

interface StreakDisplayProps {
  streak: number;
  multiplier?: number;
  longestStreak?: number;
  size?: "sm" | "md" | "lg";
}

const ICON_SIZE = { sm: 20, md: 28, lg: 36 } as const;

export function StreakDisplay({
  streak,
  multiplier = 1,
  longestStreak,
  size = "md",
}: StreakDisplayProps) {
  const days = `${streak} ${streak === 1 ? "day" : "days"}`;
  const bonus = multiplier > 1 ? `${multiplier.toFixed(1)}x XP` : null;
  const best =
    longestStreak !== undefined && longestStreak > streak
      ? `Best: ${longestStreak}`
      : null;
  return (
    <View
      style={styles.container}
      accessible
      accessibilityLabel={[`Streak: ${days}`, bonus, best]
        .filter(Boolean)
        .join(". ")}
    >
      <Ionicons
        name="flame-outline"
        size={ICON_SIZE[size]}
        color={theme.colors.primaryDark}
      />
      <Text style={kit.strong}>{days}</Text>
      {bonus ? <Text style={kit.muted}>{bonus}</Text> : null}
      {best ? <Text style={kit.muted}>{best}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "center", justifyContent: "center", gap: 2 },
});

export default StreakDisplay;
