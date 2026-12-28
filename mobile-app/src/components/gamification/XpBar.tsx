/**
 * Level and progress to the next one.
 *
 * The API sends the total XP earned (`currentXp`) and the XP still needed
 * (`xpToNextLevel`), so the two are never "x out of y". Pass `levelProgress`
 * (GET /gamification/progress, level.progress) for the position inside the
 * current level.
 */

import React from "react";
import { Text, View } from "react-native";
import { kit, Meter } from "../ScreenKit";

interface XpBarProps {
  currentXp: number;
  xpToNextLevel: number;
  currentLevel: number;
  levelTitle?: string;
  /** 0 to 100. Without it the bar shows the share of the next level's total. */
  levelProgress?: number;
  showDetails?: boolean;
}

export function XpBar({
  currentXp,
  xpToNextLevel,
  currentLevel,
  levelTitle,
  levelProgress,
  showDetails = true,
}: XpBarProps) {
  const nextLevelTotal = currentXp + xpToNextLevel;
  const percent =
    levelProgress ??
    (nextLevelTotal > 0 ? (currentXp / nextLevelTotal) * 100 : 0);
  const remaining = `${xpToNextLevel.toLocaleString()} XP to next level`;

  return (
    <View style={{ gap: 8 }}>
      {showDetails ? (
        <View style={kit.row}>
          <Text style={kit.strong}>
            {levelTitle
              ? `Level ${currentLevel}, ${levelTitle}`
              : `Level ${currentLevel}`}
          </Text>
          <Text style={kit.muted}>{`${currentXp.toLocaleString()} XP`}</Text>
        </View>
      ) : null}
      <Meter percent={percent} label={`Level ${currentLevel}. ${remaining}`} />
      {showDetails ? <Text style={kit.muted}>{remaining}</Text> : null}
    </View>
  );
}

export default XpBar;
