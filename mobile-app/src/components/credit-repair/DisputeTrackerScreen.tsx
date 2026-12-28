/** The person's disputes: what each one is about and where it stands. */

import React, { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Button } from "../Button";
import {
  bureauName,
  ChoiceGroup,
  EmptyPanel,
  ErrorPanel,
  formatDate,
  LinkRow,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../credit/ScreenKit";
import { DISPUTE_STATUS_LABELS, readableType } from "../disputes/disputeLabels";
import { useDisputeStore } from "../../store/disputeStore";
import type { Dispute, DisputeStatus } from "../../services/api/types";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "draft", label: "Drafts" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
] as const;

type Filter = (typeof FILTERS)[number]["value"];

const FILTER_STATUSES: Record<
  Exclude<Filter, "all">,
  readonly DisputeStatus[]
> = {
  draft: ["draft", "ready"],
  open: ["sent", "pending", "in_progress", "under_review"],
  closed: ["resolved", "rejected"],
};

function matches(dispute: Dispute, filter: Filter): boolean {
  return filter === "all" || FILTER_STATUSES[filter].includes(dispute.status);
}

function DisputeRow({ dispute }: { dispute: Dispute }) {
  const title =
    dispute.creditorName || readableType(dispute.itemType) || "Dispute";
  const created = formatDate(dispute.createdAt);
  const detail = [
    dispute.bureau ? bureauName(dispute.bureau) : "Bureau not recorded",
    created ? `Created ${created}` : null,
  ]
    .filter(Boolean)
    .join(". ");
  const status = DISPUTE_STATUS_LABELS[dispute.status];
  return (
    <LinkRow
      title={title}
      detail={detail}
      meta={status}
      accessibilityLabel={`${title}. ${detail}. ${status}`}
      onPress={() => router.push(`/dispute/${dispute.id}`)}
    />
  );
}

function DisputeList({ disputes }: { disputes: Dispute[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const shown = disputes.filter((dispute) => matches(dispute, filter));
  return (
    <Section title="Your disputes">
      <ChoiceGroup
        label="Show"
        options={FILTERS}
        value={filter}
        onChange={setFilter}
      />
      {shown.length === 0 ? <Note>No disputes match this.</Note> : null}
      {shown.map((dispute) => (
        <DisputeRow key={dispute.id} dispute={dispute} />
      ))}
    </Section>
  );
}

export function DisputeTrackerScreen() {
  const { disputes, isLoading, error, fetchDisputes } = useDisputeStore();
  const [isRefreshing, setIsRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void fetchDisputes();
    }, [fetchDisputes]),
  );

  const refresh = async () => {
    setIsRefreshing(true);
    await fetchDisputes();
    setIsRefreshing(false);
  };

  const isEmpty = disputes.length === 0;
  return (
    <Screen
      header={<ScreenHeader title="Disputes" hideBack />}
      refreshing={isRefreshing}
      onRefresh={() => void refresh()}
    >
      {error ? (
        <View testID="disputes-error">
          <ErrorPanel message={error} onRetry={() => void fetchDisputes()} />
        </View>
      ) : null}
      {!error && isEmpty && isLoading ? (
        <View testID="disputes-loading">
          <LoadingPanel message="Loading your disputes..." />
        </View>
      ) : null}
      {!error && isEmpty && !isLoading ? (
        <View testID="disputes-empty">
          <EmptyPanel
            title="No disputes yet"
            message="Found a mistake on a credit report? Write a dispute, then mail it to the bureau."
            actionLabel="Start a dispute"
            onAction={() => router.push("/dispute/create")}
          />
        </View>
      ) : null}
      {!error && !isEmpty ? (
        <>
          <Button
            title="Start a dispute"
            onPress={() => router.push("/dispute/create")}
          />
          <DisputeList disputes={disputes} />
        </>
      ) : null}
      <Section title="Write a letter">
        <LinkRow
          title="Letter templates"
          detail="Uses no credits"
          icon="document-text-outline"
          onPress={() => router.push("/dispute/templates")}
        />
        <LinkRow
          title="Dispute strategies"
          detail="Letters written for one situation"
          icon="list-outline"
          onPress={() => router.push("/dispute/strategies")}
        />
        <LinkRow
          title="Results so far"
          detail="What came of the disputes you have closed"
          icon="stats-chart-outline"
          onPress={() => router.push("/analytics/disputes")}
        />
      </Section>
    </Screen>
  );
}
