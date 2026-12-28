/** Credit monitoring: which bureaus are connected, and the latest alerts. */

import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { AlertRow } from "../../src/components/credit/AlertRow";
import { BureauConnectionFacts } from "../../src/components/credit/BureauConnectionFacts";
import {
  ErrorPanel,
  LinkRow,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { useCreditStore } from "../../src/store/creditStore";

const RECENT_COUNT = 3;

function Connections({ onRetry }: { onRetry: () => void }) {
  const { monitoringStatus, monitoringError } = useCreditStore();
  if (monitoringError) {
    return <ErrorPanel message={monitoringError} onRetry={onRetry} />;
  }
  if (!monitoringStatus) {
    return <LoadingPanel message="Loading your connections..." />;
  }
  return <BureauConnectionFacts connections={monitoringStatus.connections} />;
}

function RecentAlerts({ onRetry }: { onRetry: () => void }) {
  const { alerts, unreadAlertCount, isLoadingAlerts, alertError } =
    useCreditStore();
  if (alertError) return <ErrorPanel message={alertError} onRetry={onRetry} />;
  if (isLoadingAlerts && alerts.length === 0) {
    return <LoadingPanel message="Loading your alerts..." />;
  }
  return (
    <Section title="Recent alerts">
      <Note>
        {alerts.length === 0
          ? "No alerts yet. That does not mean nothing changed on your reports."
          : `${unreadAlertCount} not read`}
      </Note>
      {alerts.slice(0, RECENT_COUNT).map((alert) => (
        <AlertRow key={alert.id} alert={alert} />
      ))}
      {alerts.length > 0 ? (
        <LinkRow
          title="All alerts"
          onPress={() => router.push("/monitoring/alerts")}
        />
      ) : null}
    </Section>
  );
}

export default function CreditMonitoringScreen() {
  const { fetchMonitoringStatus, fetchAlerts } = useCreditStore();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(
    () => Promise.all([fetchMonitoringStatus(), fetchAlerts()]),
    [fetchMonitoringStatus, fetchAlerts],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  };

  return (
    <Screen
      header={<ScreenHeader title="Credit monitoring" />}
      refreshing={isRefreshing}
      onRefresh={() => void refresh()}
    >
      <View testID="monitoring-connections">
        <Connections onRetry={() => void fetchMonitoringStatus()} />
      </View>
      <View testID="monitoring-alerts">
        <RecentAlerts onRetry={() => void fetchAlerts()} />
      </View>
      <Section title="Manage">
        <LinkRow
          title="Monitoring settings"
          detail="Which bureaus and changes to watch"
          icon="settings-outline"
          onPress={() => router.push("/monitoring/settings")}
        />
        <LinkRow
          title="Protect your identity"
          detail="Freeze your credit, or report identity theft"
          icon="shield-outline"
          onPress={() => router.push("/identity")}
        />
      </Section>
    </Screen>
  );
}
