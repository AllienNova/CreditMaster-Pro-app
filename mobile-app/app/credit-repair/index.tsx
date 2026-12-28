/** Where a person's disputes stand, and the tools for fixing a report. */

import React, { useCallback, useEffect } from "react";
import { View } from "react-native";
import { router, type Href } from "expo-router";
import {
  Body,
  ErrorPanel,
  Fact,
  LinkRow,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { useCreditStore } from "../../src/store/creditStore";
import { useDisputeStore } from "../../src/store/disputeStore";
import type { Dispute } from "../../src/services/api/types";

const TOOLS: readonly {
  title: string;
  detail: string;
  icon: React.ComponentProps<typeof LinkRow>["icon"];
  href: Href;
}[] = [
  {
    title: "Dispute Center",
    detail: "Write a dispute and keep track of it",
    icon: "document-text-outline",
    href: "/(tabs)/disputes",
  },
  {
    title: "Goodwill letters",
    detail: "Ask a creditor to forgive a late payment",
    icon: "mail-outline",
    href: "/credit-repair/goodwill",
  },
  {
    title: "Credit inquiries",
    detail: "See who has checked your credit",
    icon: "search-outline",
    href: "/credit-repair/inquiries",
  },
  {
    title: "Debt negotiation",
    detail: "Write to a collector about a debt",
    icon: "chatbubbles-outline",
    href: "/credit-repair/negotiate",
  },
  {
    title: "Credit builder",
    detail: "Tools for building your credit",
    icon: "trending-up-outline",
    href: "/credit-builder",
  },
  {
    title: "Bills",
    detail: "What is due, and when",
    icon: "calendar-outline",
    href: "/financial/bills",
  },
];

const CLOSED_STATUSES: readonly Dispute["status"][] = [
  "resolved",
  "rejected",
  "deleted",
];

function WhereYouStand() {
  const { disputes, isLoading, error, fetchDisputes } = useDisputeStore();
  const { currentScore, isLoadingScores, scoreError, fetchScores } =
    useCreditStore();

  const load = useCallback(() => {
    void fetchDisputes();
    void fetchScores();
  }, [fetchDisputes, fetchScores]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <View testID="credit-repair-hub-error">
        <ErrorPanel message={error} onRetry={load} />
      </View>
    );
  }
  const isWaiting = isLoading || isLoadingScores;
  if (isWaiting && disputes.length === 0 && currentScore === null) {
    return (
      <View testID="credit-repair-hub-loading">
        <LoadingPanel message="Loading your disputes and scores..." />
      </View>
    );
  }
  const active = disputes.filter((d) => !CLOSED_STATUSES.includes(d.status));
  const resolved = disputes.filter((d) => d.status === "resolved");
  const scoreText = scoreError ? "Could not load" : "No score yet";
  return (
    <View testID="credit-repair-hub-stats">
      <Section title="Where you stand">
        <Fact label="Active Disputes" value={String(active.length)} />
        <Fact label="Resolved" value={String(resolved.length)} />
        <Fact
          label="Average score across bureaus"
          value={currentScore === null ? scoreText : String(currentScore)}
        />
      </Section>
    </View>
  );
}

export default function CreditRepairScreen() {
  return (
    <Screen header={<ScreenHeader title="Credit repair" />}>
      <WhereYouStand />
      <Section title="Repair Tools">
        {TOOLS.map((tool) => (
          <LinkRow
            key={tool.title}
            title={tool.title}
            detail={tool.detail}
            icon={tool.icon}
            onPress={() => router.push(tool.href)}
          />
        ))}
      </Section>
      <Section title="Where to start">
        <Body>
          Check your reports for anything that is wrong, and dispute that first.
          You can dispute a mistake yourself for free.
        </Body>
        <Note>
          Accurate information cannot be made to come off your report before its
          time.
        </Note>
      </Section>
    </Screen>
  );
}
