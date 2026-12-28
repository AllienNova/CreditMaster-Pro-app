/**
 * Bureau scores side by side (GET /credit-monitoring/scores).
 *
 * Accounts, inquiries and negative items are not compared: reports are not
 * read into fields, so there is nothing to compare.
 */

import React, { useEffect } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  EmptyNote,
  ErrorState,
  Heading,
  kit,
  LinkRow,
  LoadingState,
} from "../../src/components/ScreenKit";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { getScoreLabel } from "../../src/constants/theme";
import { useCreditStore } from "../../src/store/creditStore";
import { formatDay } from "../../src/utils/coachMath";

const BUREAUS = [
  { id: "equifax", name: "Equifax" },
  { id: "experian", name: "Experian" },
  { id: "transunion", name: "TransUnion" },
] as const;

export default function ComparisonScreen() {
  const router = useRouter();
  const { scores, isLoadingScores, scoreError, fetchScores } = useCreditStore();

  useEffect(() => {
    void fetchScores();
  }, [fetchScores]);

  const known = scores.filter(({ score }) => score > 0);
  const values = known.map(({ score }) => score);
  const gap = Math.max(...values) - Math.min(...values);

  return (
    <SafeAreaView style={kit.screen} edges={["top"]}>
      <ScreenHeader title="Bureau Comparison" />
      <ScrollView contentContainerStyle={kit.content}>
        {scoreError ? (
          <ErrorState
            message="Your bureau scores could not be loaded."
            onRetry={() => void fetchScores()}
          />
        ) : isLoadingScores && known.length === 0 ? (
          <LoadingState label="Loading your bureau scores" />
        ) : known.length === 0 ? (
          <EmptyNote
            title="No bureau scores on file"
            message="Fynvita cannot get scores from the bureaus yet."
          />
        ) : (
          <>
            {BUREAUS.map(({ id, name }) => {
              const entry = known.find(({ bureau }) => bureau === id);
              const day = formatDay(entry?.date);
              return (
                <View key={id} style={kit.card} accessible>
                  <Text style={kit.strong}>{name}</Text>
                  <Text style={entry ? kit.figure : kit.body}>
                    {entry ? entry.score : "No score on file"}
                  </Text>
                  {entry ? (
                    <Text style={kit.muted}>
                      {[getScoreLabel(entry.score), day ? `Dated ${day}` : null]
                        .filter(Boolean)
                        .join(". ")}
                    </Text>
                  ) : null}
                </View>
              );
            })}
            {known.length > 1 ? (
              <Text style={kit.body}>
                {`The highest and lowest are ${gap} ${gap === 1 ? "point" : "points"} apart.`}
              </Text>
            ) : null}
          </>
        )}

        <Heading>Why scores differ</Heading>
        <Text style={kit.muted}>
          You do not have just one credit score. It depends on the scoring model,
          which bureau the data came from and the day it was worked out. To find
          an error, read each report and compare the accounts yourself.
        </Text>
        <LinkRow
          icon="book-outline"
          title="How to dispute an error"
          onPress={() => router.push("/help/guide-detail?id=dispute-errors")}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
