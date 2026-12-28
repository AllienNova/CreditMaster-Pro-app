/** Every credit alert on the account. */

import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { Button } from "../../src/components/Button";
import { AlertRow } from "../../src/components/credit/AlertRow";
import {
  ChoiceGroup,
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import type { MonitoringAlert } from "../../src/services/api/credit";
import { useCreditStore } from "../../src/store/creditStore";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "new", label: "New" },
  { value: "important", label: "High importance" },
] as const;

type Filter = (typeof FILTERS)[number]["value"];

const FILTER_TESTS: Record<Filter, (alert: MonitoringAlert) => boolean> = {
  all: () => true,
  new: (alert) => !alert.acknowledged,
  important: ({ severity }) => severity === "high" || severity === "critical",
};

function AlertList({ alerts }: { alerts: MonitoringAlert[] }) {
  const acknowledgeAllAlerts = useCreditStore(
    (state) => state.acknowledgeAllAlerts,
  );
  const [filter, setFilter] = useState<Filter>("all");
  const [isMarking, setIsMarking] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const shown = alerts.filter(FILTER_TESTS[filter]);

  const markAllRead = async () => {
    setIsMarking(true);
    setHasFailed(false);
    setHasFailed(!(await acknowledgeAllAlerts()));
    setIsMarking(false);
  };

  return (
    <>
      <ChoiceGroup
        label="Show"
        options={FILTERS}
        value={filter}
        onChange={setFilter}
      />
      {alerts.some(FILTER_TESTS.new) ? (
        <Button
          title="Mark all as read"
          variant="outline"
          loading={isMarking}
          onPress={() => void markAllRead()}
        />
      ) : null}
      {hasFailed ? (
        <ErrorPanel message="We could not mark your alerts as read." />
      ) : null}
      <Section title="Alerts">
        {shown.length === 0 ? <Note>No alerts match this.</Note> : null}
        {shown.map((alert) => (
          <AlertRow key={alert.id} alert={alert} />
        ))}
      </Section>
    </>
  );
}

export default function AlertsScreen() {
  const { alerts, isLoadingAlerts, alertError, fetchAlerts } = useCreditStore();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(() => {
    void fetchAlerts();
  }, [fetchAlerts]);
  useEffect(load, [load]);

  const refresh = async () => {
    setIsRefreshing(true);
    await fetchAlerts();
    setIsRefreshing(false);
  };

  const isEmpty = alerts.length === 0;
  return (
    <Screen
      header={<ScreenHeader title="Credit alerts" />}
      refreshing={isRefreshing}
      onRefresh={() => void refresh()}
    >
      {alertError ? <ErrorPanel message={alertError} onRetry={load} /> : null}
      {!alertError && isEmpty && isLoadingAlerts ? (
        <View testID="alerts-loading">
          <LoadingPanel message="Loading your alerts..." />
        </View>
      ) : null}
      {!alertError && isEmpty && !isLoadingAlerts ? (
        <View testID="alerts-empty">
          <EmptyPanel
            title="No alerts yet"
            message="That does not mean nothing changed on your reports. Read them yourself from time to time."
          />
        </View>
      ) : null}
      {!alertError && !isEmpty ? <AlertList alerts={alerts} /> : null}
    </Screen>
  );
}
