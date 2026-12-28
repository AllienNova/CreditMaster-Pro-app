/**
 * Rewards home: level, streak, today's quests and earned badges, all from
 * /gamification/*. Each section reports its own loading and failure.
 */

import React, { useEffect } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  BadgeCard,
  QuestCard,
  StreakDisplay,
  XpBar,
} from "../../src/components/gamification";
import {
  ErrorState,
  Heading,
  kit,
  LinkRow,
  LoadingState,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import {
  loadedToday,
  useGamificationStore,
} from "../../src/store/gamificationStore";

const SHOWN = 3;

function LevelSection() {
  const { progress, progressError, fetchProgress } = useGamificationStore();
  // A stored or partial payload may lack any of these.
  if (progress?.level && progress.xp && progress.streak) {
    const { level, xp, streak } = progress;
    return (
      <View style={kit.card}>
        <XpBar
          currentXp={xp.current}
          xpToNextLevel={xp.toNextLevel}
          currentLevel={level.current}
          levelTitle={level.title}
          levelProgress={level.progress}
        />
        <StreakDisplay
          streak={streak.days}
          multiplier={streak.multiplier}
          longestStreak={streak.longestStreak}
        />
        {progressError ? (
          <ErrorState
            message="This could not be updated. These are the last figures loaded."
            onRetry={() => void fetchProgress()}
          />
        ) : null}
      </View>
    );
  }
  return progressError ? (
    <ErrorState
      message="Your level could not be loaded."
      onRetry={() => void fetchProgress()}
    />
  ) : (
    <LoadingState label="Loading your level" />
  );
}

function QuestSection() {
  const {
    quests,
    lastQuestsFetch,
    questsError,
    isCompletingQuest,
    fetchQuests,
    completeQuest,
  } = useGamificationStore();

  const claim = async (questId: string) => {
    if (!(await completeQuest(questId))) {
      Alert.alert("Not claimed", "The XP could not be claimed. Try again.");
    }
  };

  if (questsError) {
    return (
      <ErrorState
        message="Today's quests could not be loaded."
        onRetry={() => void fetchQuests()}
      />
    );
  }
  if (!loadedToday(lastQuestsFetch)) {
    return <LoadingState label="Loading today's quests" />;
  }
  if (quests.length === 0) {
    return <Text style={kit.muted}>There are no quests today.</Text>;
  }
  return (
    <>
      {quests.slice(0, SHOWN).map((quest) => (
        <QuestCard
          key={quest.questId}
          quest={quest}
          claiming={isCompletingQuest}
          onClaim={() => void claim(quest.questId)}
        />
      ))}
    </>
  );
}

function BadgeSection() {
  const { earnedBadges, lastBadgesFetch, badgesError, fetchBadges } =
    useGamificationStore();
  if (badgesError) {
    return (
      <ErrorState
        message="Your badges could not be loaded."
        onRetry={() => void fetchBadges()}
      />
    );
  }
  if (!lastBadgesFetch) return <LoadingState label="Loading your badges" />;
  if (earnedBadges.length === 0) {
    return <Text style={kit.muted}>You have not earned a badge yet.</Text>;
  }
  return (
    <>
      {earnedBadges.slice(0, SHOWN).map(({ badge, earnedAt }) => (
        <BadgeCard key={badge.id} badge={badge} isEarned earnedDate={earnedAt} />
      ))}
    </>
  );
}

export default function RewardsScreen() {
  const router = useRouter();
  const { fetchProgress, fetchBadges, fetchQuests, updateStreak } =
    useGamificationStore();

  useEffect(() => {
    void fetchBadges();
    void fetchQuests();
    // In order, so the older read cannot land after the check-in's own.
    void fetchProgress().then(updateStreak);
  }, [fetchBadges, fetchProgress, fetchQuests, updateStreak]);

  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title="Rewards" />
      <ScrollView contentContainerStyle={kit.content}>
        <LevelSection />
        <Heading>Today&apos;s quests</Heading>
        <QuestSection />
        <LinkRow
          icon="checkbox-outline"
          title="See all quests"
          onPress={() => router.push("/rewards/quests")}
        />
        <Heading>Earned badges</Heading>
        <BadgeSection />
        <LinkRow
          icon="ribbon-outline"
          title="See all badges"
          onPress={() => router.push("/rewards/badges")}
        />
        <LinkRow
          icon="podium-outline"
          title="Leaderboard"
          onPress={() => router.push("/rewards/leaderboard")}
        />
        <Text style={kit.muted}>
          XP and badges mark your activity in the app. They have no cash value
          and do not affect your credit.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
