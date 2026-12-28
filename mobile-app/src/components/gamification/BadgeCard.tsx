/** One badge: name, what it is for and whether it is earned, in words. */

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { lightTheme as theme } from "../../constants/theme";
import type { Badge } from "../../services/api/gamification";
import { formatCategory, formatDay } from "../../utils/coachMath";
import { kit } from "../ScreenKit";

interface BadgeCardProps {
  badge: Badge;
  isEarned?: boolean;
  /** 0 to 100, for a badge that is under way. */
  progress?: number;
  earnedDate?: string;
}

function badgeStatus(
  isEarned: boolean,
  progress: number,
  earnedDate: string | undefined,
): string {
  if (isEarned) {
    const day = formatDay(earnedDate);
    return day ? `Earned ${day}` : "Earned";
  }
  return progress > 0 ? `${Math.floor(progress)}% done` : "Locked";
}

export function BadgeCard({
  badge,
  isEarned = false,
  progress = 0,
  earnedDate,
}: BadgeCardProps) {
  return (
    <View style={[kit.card, styles.card]} accessible>
      <Ionicons
        name={isEarned ? "ribbon" : "lock-closed-outline"}
        size={28}
        color={isEarned ? theme.colors.primaryDark : theme.colors.textSecondary}
      />
      <View style={styles.text}>
        <Text style={kit.strong}>{badge.name}</Text>
        <Text style={kit.muted}>{badge.description}</Text>
        <Text style={kit.muted}>
          {[
            badgeStatus(isEarned, progress, earnedDate),
            badge.rarity ? formatCategory(badge.rarity) : null,
            `${badge.xpReward} XP`,
          ]
            .filter(Boolean)
            .join(". ")}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center" },
  text: { flex: 1, gap: 2 },
});

export default BadgeCard;
