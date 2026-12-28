/** Which credit bureaus are connected, and when each was last read. */

import React, { useCallback, useEffect } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import {
  ErrorPanel,
  LinkRow,
  LoadingPanel,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { BureauConnectionFacts } from "../../src/components/credit/BureauConnectionFacts";
import { useCreditStore } from "../../src/store/creditStore";

export default function BureauConnectionsScreen() {
  const { monitoringStatus, monitoringError, fetchMonitoringStatus } =
    useCreditStore();
  const load = useCallback(() => {
    void fetchMonitoringStatus();
  }, [fetchMonitoringStatus]);
  useEffect(load, [load]);

  return (
    <Screen header={<ScreenHeader title="Bureau connections" />}>
      {monitoringError ? (
        <ErrorPanel message={monitoringError} onRetry={load} />
      ) : null}
      {!monitoringError && !monitoringStatus ? (
        <View testID="bureaus-loading">
          <LoadingPanel message="Loading your connections..." />
        </View>
      ) : null}
      {!monitoringError && monitoringStatus ? (
        <BureauConnectionFacts connections={monitoringStatus.connections} />
      ) : null}
      <Section title="Change a connection">
        <LinkRow
          title="Connected accounts"
          detail="Connect or disconnect in settings"
          onPress={() => router.push("/settings/connected-accounts")}
        />
      </Section>
    </Screen>
  );
}
