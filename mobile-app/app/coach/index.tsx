/**
 * Coach home: what the coach endpoint worked out from the user's own rows.
 *
 * A figure the server could not work out is said to be missing. This screen
 * used to fill the gaps with a score of 0, "stable", "healthy" and "$0
 * savings", and showed the same thing when the request failed.
 */

import React, { useEffect } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { ScreenError } from "../../src/components/ScreenError";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { Heading, kit, LinkRow } from "../../src/components/ScreenKit";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { useGeminiAvailability } from "../../src/hooks/useGeminiAvailability";
import { useCoachStore } from "../../src/store";
import type { CoachDashboard } from "../../src/types/coach.types";
import { formatMoney } from "../../src/utils/money";

const TITLE = "AI Financial Coach";
const SHOWN_RECOMMENDATIONS = 3;

const BUDGET_NOTES: Record<
  NonNullable<CoachDashboard["budgetHealth"]>,
  string
> = {
  healthy: "No budget is over its limit.",
  warning: "At least one budget is over its limit.",
  critical: "Three or more budgets are over their limits.",
};

function goalsNote({ activeGoals, goalsOnTrack }: CoachDashboard): string {
  return activeGoals > 0
    ? `${goalsOnTrack} of ${activeGoals} on track`
    : "No goals in progress";
}

function ScoreCard({ dashboard }: { dashboard: CoachDashboard }) {
  const { healthScore, budgetHealth } = dashboard;
  return (
    <View style={kit.card}>
      <Heading>Financial health</Heading>
      {healthScore === null ? (
        <Text style={kit.body}>
          Not enough data for a score yet. Link an account to get one.
        </Text>
      ) : (
        <Text style={kit.figure}>{Math.round(healthScore)} out of 100</Text>
      )}
      <Text style={kit.muted}>
        {budgetHealth ? BUDGET_NOTES[budgetHealth] : "No budgets set yet."}
      </Text>
    </View>
  );
}

function SuggestionList({ items }: { items: CoachDashboard["topRecommendations"] }) {
  if (items.length === 0) return null;
  return (
    <View style={kit.card}>
      <Heading>What to look at first</Heading>
      {items.slice(0, SHOWN_RECOMMENDATIONS).map((item) => (
        <View key={item.id}>
          <Text style={kit.strong}>{item.title}</Text>
          <Text style={kit.muted}>{item.description}</Text>
        </View>
      ))}
    </View>
  );
}

export default function CoachDashboardScreen() {
  const router = useRouter();
  const researchOn = useGeminiAvailability()?.tools ?? false;
  const { dashboard, dashboardLoading, dashboardError, fetchDashboard } =
    useCoachStore();

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  // A failed refresh must not leave old figures looking current.
  if (dashboardError) {
    return (
      <ScreenError
        title={TITLE}
        message="Your coach summary could not be loaded."
        onRetry={fetchDashboard}
      />
    );
  }
  if (!dashboard) {
    return <ScreenLoading title={TITLE} message="Loading your coach..." />;
  }

  const open = (href: string) => () => router.push(href as Href);
  const { nextMilestone } = dashboard;

  return (
    <ScrollView
      style={kit.screen}
      contentContainerStyle={kit.content}
      refreshControl={
        <RefreshControl refreshing={dashboardLoading} onRefresh={fetchDashboard} />
      }
    >
      <ScreenHeader title={TITLE} />
      <Text style={kit.body}>{dashboard.coachMessage}</Text>
      <ScoreCard dashboard={dashboard} />
      <SuggestionList items={dashboard.topRecommendations} />
      {nextMilestone ? (
        <View style={kit.card}>
          <Heading>Next milestone</Heading>
          <Text style={kit.strong}>{nextMilestone.name}</Text>
          <Text style={kit.muted}>
            {nextMilestone.goalName}, {formatMoney(nextMilestone.targetAmount, 0)}
          </Text>
        </View>
      ) : null}
      <LinkRow
        icon="bulb-outline"
        title="Recommendations"
        onPress={open("/coach/recommendations")}
      />
      <LinkRow
        icon="flag-outline"
        title="Goals"
        subtitle={goalsNote(dashboard)}
        onPress={open("/coach/goals")}
      />
      <LinkRow
        icon="wallet-outline"
        title="Budget"
        onPress={open("/coach/budget")}
      />
      <LinkRow
        icon="trending-down-outline"
        title="Debt"
        onPress={open("/coach/debt-strategy")}
      />
      {researchOn ? (
        <LinkRow
          icon="search-outline"
          title="Research"
          onPress={() => router.push("/coach/voice")}
        />
      ) : null}
    </ScrollView>
  );
}
