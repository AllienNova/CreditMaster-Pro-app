/** Opportunity Radar: the selection engine's rankings, refreshed while open. */

import React from "react";
import { RefreshControl, ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ScreenHeader } from "../ScreenHeader";
import { useISE } from "../../hooks/useISE";
import { OpportunityRadar } from "./OpportunityRadar";
import { ErrorState, LoadingState, Notice, ui } from "./TradingUi";
import { dayAndTime } from "./tradingFormat";

export interface OpportunityRadarScreenProps {
  onSymbolSelect?: (symbol: string) => void;
}

const openChart = (symbol: string) =>
  router.push({ pathname: "/trading/chart", params: { symbol } });

export function OpportunityRadarScreen({ onSymbolSelect = openChart }: OpportunityRadarScreenProps) {
  const { state, refresh } = useISE({ pollingIntervalMs: 30000 });
  const { lastUpdate, error, isLoading, rankings, recentEvents } = state;

  return (
    <SafeAreaView style={ui.screen}>
      <ScreenHeader title="Opportunity Radar" />
      <ScrollView
        contentContainerStyle={ui.content}
        refreshControl={
          <RefreshControl refreshing={isLoading && lastUpdate !== null} onRefresh={refresh} />
        }
      >
        {lastUpdate === null ? (
          error ? (
            <ErrorState
              title="We couldn't load the rankings"
              message="The trading service did not answer. Check your connection and try again."
              onRetry={refresh}
            />
          ) : (
            <LoadingState label="Loading rankings" />
          )
        ) : (
          <>
            {error ? (
              <Notice alert onRetry={refresh}>
                {"We couldn't reload the rankings. These may be out of date."}
              </Notice>
            ) : null}
            <Text style={ui.small}>Loaded {dayAndTime(lastUpdate.getTime())}</Text>
            <OpportunityRadar
              rankings={rankings}
              changes={recentEvents.map((event) => ({
                id: event.id,
                message: `${event.symbol}: ${event.reason}`,
                timestamp: new Date(event.timestamp).getTime(),
              }))}
              onSymbolPress={onSymbolSelect}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

export default OpportunityRadarScreen;
