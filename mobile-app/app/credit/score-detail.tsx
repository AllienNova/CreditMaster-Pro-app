/** One bureau's score, when it was read, and where to go next. */

import React, { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { ScoreGauge } from "../../src/components/ScoreGauge";
import {
  bureauName,
  ChoiceGroup,
  EmptyPanel,
  ErrorPanel,
  Fact,
  formatDate,
  LinkRow,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { useScreenLoad } from "../../src/components/credit/useScreenLoad";
import type { CreditScore } from "../../src/services/api/types";
import { useCreditStore } from "../../src/store/creditStore";

function ScoreCard({ score }: { score: CreditScore }) {
  return (
    <Section title={bureauName(score.bureau)}>
      <View style={styles.gauge}>
        <ScoreGauge score={score.score} />
      </View>
      <Fact
        label="Score date"
        value={formatDate(score.date) || "Not recorded"}
      />
      <Note>
        Each bureau can hold different information, so scores differ. Lenders
        set their own cutoffs.
      </Note>
    </Section>
  );
}

function ScorePicker({
  scores,
  initial,
}: {
  scores: readonly CreditScore[];
  initial?: string;
}) {
  const [selected, setSelected] = useState(initial?.toLowerCase());
  const score = scores.find(({ bureau }) => bureau === selected) ?? scores[0];
  return (
    <>
      {scores.length > 1 ? (
        <ChoiceGroup
          label="Bureau"
          options={scores.map(({ bureau }) => ({
            value: bureau,
            label: bureauName(bureau),
          }))}
          value={score.bureau}
          onChange={setSelected}
        />
      ) : null}
      <ScoreCard score={score} />
    </>
  );
}

export default function ScoreDetailScreen() {
  const { bureau } = useLocalSearchParams<{ bureau?: string }>();
  const { scores, scoreError, fetchScores } = useCreditStore();
  const load = useCallback(() => fetchScores(), [fetchScores]);
  const { hasLoaded, isRefreshing, refresh } = useScreenLoad(load);

  const hasScores = scores.length > 0;
  return (
    <Screen
      header={<ScreenHeader title="Score details" />}
      refreshing={isRefreshing}
      onRefresh={() => void refresh()}
    >
      {scoreError ? (
        <ErrorPanel message={scoreError} onRetry={() => void refresh()} />
      ) : null}
      {!scoreError && !hasScores && !hasLoaded ? (
        <View testID="score-loading">
          <LoadingPanel message="Loading your score..." />
        </View>
      ) : null}
      {!scoreError && !hasScores && hasLoaded ? (
        <EmptyPanel
          title="No score yet"
          message="A score appears here after a bureau is connected and read."
          actionLabel="See bureau connections"
          onAction={() => router.push("/monitoring/bureaus")}
        />
      ) : null}
      {!scoreError && hasScores ? (
        <ScorePicker scores={scores} initial={bureau} />
      ) : null}
      <Section title="More">
        <LinkRow
          title="Score history"
          onPress={() => router.push("/credit/history")}
        />
        <LinkRow
          title="Credit factors"
          onPress={() => router.push("/credit/factors")}
        />
        <LinkRow
          title="Credit builder"
          onPress={() => router.push("/credit-builder")}
        />
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({ gauge: { alignItems: "center" } });
