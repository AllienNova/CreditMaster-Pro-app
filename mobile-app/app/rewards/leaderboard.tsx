/** Rankings (GET /gamification/leaderboard). Nobody is ranked until the server says so. */

import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  Chip,
  EmptyNote,
  ErrorState,
  kit,
  LoadingState,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import type {
  LeaderboardEntry,
  LeaderboardType,
} from "../../src/services/api/gamification";
import { useGamificationStore } from "../../src/store/gamificationStore";

const BOARDS: { type: LeaderboardType; label: string }[] = [
  { type: "weekly_xp", label: "Weekly XP" },
  { type: "monthly_xp", label: "Monthly XP" },
  { type: "streak", label: "Streak" },
];

function RankRow({ entry, unit }: { entry: LeaderboardEntry; unit: string }) {
  return (
    <View style={[kit.card, kit.row]} accessible>
      <Text style={kit.strong}>
        {`${entry.rank}. ${entry.displayName}${entry.isCurrentUser ? " (you)" : ""}`}
      </Text>
      <Text style={kit.body}>{`${entry.value.toLocaleString()} ${unit}`}</Text>
    </View>
  );
}

export default function LeaderboardScreen() {
  const router = useRouter();
  const [board, setBoard] = useState<LeaderboardType>("weekly_xp");
  const [refreshing, setRefreshing] = useState(false);
  const {
    leaderboard,
    leaderboardType,
    lastLeaderboardFetch,
    userRank,
    userPercentile,
    isLoadingLeaderboard,
    leaderboardError,
    fetchLeaderboard,
  } = useGamificationStore();

  useEffect(() => {
    void fetchLeaderboard(board);
  }, [board, fetchLeaderboard]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await fetchLeaderboard(board);
    setRefreshing(false);
  }, [board, fetchLeaderboard]);

  // Rows from the board shown before must not appear under this one's name.
  const isReady = lastLeaderboardFetch !== null && leaderboardType === board;

  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title="Leaderboard" />
      <ScrollView
        contentContainerStyle={kit.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} />
        }
      >
        <View style={kit.chips}>
          {BOARDS.map(({ type, label }) => (
            <Chip
              key={type}
              label={label}
              selected={board === type}
              onPress={() => setBoard(type)}
            />
          ))}
        </View>
        {leaderboardError ? (
          <ErrorState
            message="The leaderboard could not be loaded."
            onRetry={() => void fetchLeaderboard(board)}
          />
        ) : !isReady || (isLoadingLeaderboard && leaderboard.length === 0) ? (
          <LoadingState label="Loading the leaderboard" />
        ) : leaderboard.length === 0 ? (
          <EmptyNote
            title="No rankings yet"
            message="Nobody has been ranked for this period. You can still earn XP from daily quests."
            actionTitle="View daily quests"
            onAction={() => router.push("/rewards/quests")}
          />
        ) : (
          <>
            {userRank !== null ? (
              <View style={kit.card} accessible>
                <Text style={kit.strong}>{`Your rank: ${userRank}`}</Text>
                {userPercentile !== null ? (
                  <Text style={kit.muted}>
                    {`${userPercentile}% of ranked people are below you`}
                  </Text>
                ) : null}
              </View>
            ) : (
              <Text style={kit.muted}>You are not ranked for this period.</Text>
            )}
            {leaderboard.map((entry) => (
              <RankRow
                key={entry.userId}
                entry={entry}
                unit={
                  board !== "streak"
                    ? "XP"
                    : entry.value === 1
                      ? "day"
                      : "days"
                }
              />
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
