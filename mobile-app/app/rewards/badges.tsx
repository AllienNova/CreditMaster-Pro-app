/** Every badge: earned, under way and locked (GET /gamification/badges). */

import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BadgeCard } from "../../src/components/gamification";
import {
  Chip,
  EmptyNote,
  ErrorState,
  Heading,
  kit,
  LoadingState,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import type { Badge } from "../../src/services/api/gamification";
import { useGamificationStore } from "../../src/store/gamificationStore";
import { formatCategory } from "../../src/utils/coachMath";

const CATEGORY_LABELS: Record<string, string> = {
  budget: "Budgeting",
  streak: "Streaks",
  tax: "Taxes",
};

const categoryLabel = (category: string) =>
  CATEGORY_LABELS[category] ?? formatCategory(category);

export default function BadgesScreen() {
  const [refreshing, setRefreshing] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const {
    earnedBadges,
    inProgressBadges,
    lockedBadges,
    lastBadgesFetch,
    badgesError,
    fetchBadges,
  } = useGamificationStore();

  useEffect(() => {
    void fetchBadges();
  }, [fetchBadges]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await fetchBadges();
    setRefreshing(false);
  }, [fetchBadges]);

  const all: Badge[] = [
    ...earnedBadges.map(({ badge }) => badge),
    ...inProgressBadges.map(({ badge }) => badge),
    ...lockedBadges,
  ];
  const categories = [...new Set<string>(all.map((badge) => badge.category))];
  const shown = (badge: Badge) =>
    category === null || badge.category === category;

  const groups = [
    {
      title: "Earned",
      cards: earnedBadges
        .filter(({ badge }) => shown(badge))
        .map(({ badge, earnedAt }) => (
          <BadgeCard
            key={badge.id}
            badge={badge}
            isEarned
            earnedDate={earnedAt}
          />
        )),
    },
    {
      title: "In progress",
      cards: inProgressBadges
        .filter(({ badge }) => shown(badge))
        .map(({ badge, progressPercent }) => (
          <BadgeCard key={badge.id} badge={badge} progress={progressPercent} />
        )),
    },
    {
      title: "Locked",
      cards: lockedBadges
        .filter(shown)
        .map((badge) => <BadgeCard key={badge.id} badge={badge} />),
    },
  ].filter(({ cards }) => cards.length > 0);

  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title="Badges" />
      <ScrollView
        contentContainerStyle={kit.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} />
        }
      >
        {badgesError ? (
          <ErrorState
            message="Your badges could not be loaded."
            onRetry={() => void fetchBadges()}
          />
        ) : !lastBadgesFetch ? (
          <LoadingState label="Loading your badges" />
        ) : all.length === 0 ? (
          <EmptyNote title="There are no badges to earn yet." />
        ) : (
          <>
            <Text style={kit.body}>
              {`${earnedBadges.length} of ${all.length} earned`}
            </Text>
            <View style={kit.chips}>
              <Chip
                label="All"
                selected={category === null}
                onPress={() => setCategory(null)}
              />
              {categories.map((name) => (
                <Chip
                  key={name}
                  label={categoryLabel(name)}
                  selected={category === name}
                  onPress={() => setCategory(name)}
                />
              ))}
            </View>
            {groups.map(({ title, cards }) => (
              <React.Fragment key={title}>
                <Heading>{title}</Heading>
                {cards}
              </React.Fragment>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
