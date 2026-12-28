/** One of today's quests. Progress comes from the API as a percentage. */

import React from "react";
import { Text, View } from "react-native";
import type { UserQuestProgress } from "../../services/api/gamification";
import { Button } from "../Button";
import { kit, Meter } from "../ScreenKit";

interface QuestCardProps {
  quest: UserQuestProgress;
  onClaim: () => void;
  claiming?: boolean;
}

export function QuestCard({
  quest: { quest, isCompleted, progressValue },
  onClaim,
  claiming = false,
}: QuestCardProps) {
  const percent = isCompleted
    ? 100
    : Math.min(100, Math.max(0, Math.floor(progressValue)));
  return (
    <View style={kit.card}>
      <View style={kit.row}>
        <Text style={kit.strong}>{quest.name}</Text>
        <Text style={kit.muted}>{`${quest.xpReward} XP`}</Text>
      </View>
      <Text style={kit.muted}>{quest.description}</Text>
      <Meter percent={percent} label={`${quest.name} progress`} />
      <Text style={kit.muted}>
        {isCompleted ? "Completed today" : `${percent}% done`}
      </Text>
      {percent === 100 && !isCompleted ? (
        <Button
          title="Claim XP"
          accessibilityLabel={`Claim XP for ${quest.name}`}
          onPress={onClaim}
          loading={claiming}
        />
      ) : null}
    </View>
  );
}

export default QuestCard;
