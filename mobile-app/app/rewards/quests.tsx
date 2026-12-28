/** Today's quests (GET /gamification/quests). Every quest is a daily one. */

import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { QuestCard } from "../../src/components/gamification";
import {
  EmptyNote,
  ErrorState,
  kit,
  LoadingState,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import {
  loadedToday,
  useGamificationStore,
} from "../../src/store/gamificationStore";

export default function QuestsScreen() {
  const [refreshing, setRefreshing] = useState(false);
  const {
    quests,
    questsCompletedToday,
    totalQuestsToday,
    availableXp,
    lastQuestsFetch,
    questsError,
    isCompletingQuest,
    fetchQuests,
    completeQuest,
  } = useGamificationStore();

  useEffect(() => {
    void fetchQuests();
  }, [fetchQuests]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await fetchQuests();
    setRefreshing(false);
  }, [fetchQuests]);

  const claim = async (questId: string) => {
    if (!(await completeQuest(questId))) {
      Alert.alert("Not claimed", "The XP could not be claimed. Try again.");
    }
  };

  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title="Daily quests" />
      <ScrollView
        contentContainerStyle={kit.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} />
        }
      >
        {questsError ? (
          <ErrorState
            message="Today's quests could not be loaded."
            onRetry={() => void fetchQuests()}
          />
        ) : !loadedToday(lastQuestsFetch) ? (
          <LoadingState label="Loading today's quests" />
        ) : quests.length === 0 ? (
          <EmptyNote title="There are no quests today." />
        ) : (
          <>
            <Text style={kit.body}>
              {`${questsCompletedToday} of ${totalQuestsToday || quests.length} completed today. ${availableXp} XP left to earn.`}
            </Text>
            {quests.map((quest) => (
              <QuestCard
                key={quest.questId}
                quest={quest}
                claiming={isCompletingQuest}
                onClaim={() => void claim(quest.questId)}
              />
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
