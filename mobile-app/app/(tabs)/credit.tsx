/** Credit tab: the person's own scores, and the way into every credit tool. */

import React, { useCallback, useEffect } from "react";
import { View } from "react-native";
import { router, type Href } from "expo-router";
import { BureauScores } from "../../src/components/credit/BureauScores";
import {
  EmptyPanel,
  ErrorPanel,
  LinkRow,
  LoadingPanel,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { useScreenLoad } from "../../src/components/credit/useScreenLoad";
import { useCreditStore } from "../../src/store/creditStore";

const TOOLS: readonly { title: string; detail: string; href: Href }[] = [
  {
    title: "Score history",
    detail: "Scores recorded over time",
    href: "/credit/history",
  },
  {
    title: "Credit factors",
    detail: "What goes into a score",
    href: "/credit/factors",
  },
  {
    title: "Monitoring",
    detail: "Alerts and bureau connections",
    href: "/monitoring",
  },
  {
    title: "Credit builder",
    detail: "Payments, card use, freezes and more",
    href: "/credit-builder",
  },
  {
    title: "Credit repair",
    detail: "Disputes, goodwill letters and inquiries",
    href: "/credit-repair",
  },
];

export default function CreditScreen() {
  const {
    scores,
    scoreError,
    fetchScores,
    enableBackgroundSync,
    disableBackgroundSync,
  } = useCreditStore();
  const load = useCallback(() => fetchScores(), [fetchScores]);
  const { hasLoaded, isRefreshing, refresh } = useScreenLoad(load);

  useEffect(() => {
    enableBackgroundSync();
    return () => disableBackgroundSync();
  }, [enableBackgroundSync, disableBackgroundSync]);

  const hasScores = scores.length > 0;
  return (
    <Screen
      header={<ScreenHeader title="Credit" hideBack />}
      refreshing={isRefreshing}
      onRefresh={() => void refresh()}
    >
      {scoreError ? (
        <ErrorPanel message={scoreError} onRetry={() => void refresh()} />
      ) : null}
      {!scoreError && !hasScores && !hasLoaded ? (
        <View testID="credit-loading">
          <LoadingPanel message="Loading your scores..." />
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
      {!scoreError && hasScores ? <BureauScores scores={scores} /> : null}
      <Section title="Credit tools">
        {TOOLS.map(({ title, detail, href }) => (
          <LinkRow
            key={title}
            title={title}
            detail={detail}
            onPress={() => router.push(href)}
          />
        ))}
      </Section>
    </Screen>
  );
}
