/**
 * Trading: a summary of this user's open positions, risk check, signals and
 * orders, with a way to each.
 *
 * Each part loads and fails on its own. The screen used to show "$0.00" and
 * "No open positions" when nothing had loaded, called the value of open
 * positions the "Portfolio Value", and carried a "Today" figure the server
 * works out from trades held in one process's memory.
 */

import React, { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { lightTheme as theme } from "../../src/constants/theme";
import {
  tradingApi,
  type Order,
  type RiskMetrics,
  type TradingSignal,
} from "../../src/services/api/trading";
import type { ApiResponse } from "../../src/services/api/types";
import { useAuthStore } from "../../src/store/authStore";
import { OrderEntrySheet } from "../../src/components/trading/OrderEntrySheet";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import {
  loadOwnPositions,
  totalsOf,
  type OwnPosition,
} from "../../src/components/trading/ownPositions";
import { describeSide } from "../../src/components/trading/SignalFacts";
import {
  ActionButton,
  Card,
  ErrorState,
  Figure,
  LoadingState,
  Notice,
  SectionTitle,
  ui,
} from "../../src/components/trading/TradingUi";
import { useTradingLoad, type TradingLoad } from "../../src/components/trading/useTradingLoad";
import { money, percentOfRatio, quantity } from "../../src/components/trading/tradingFormat";

interface QuickAction {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  route: Href;
}

const QUICK_ACTIONS: QuickAction[] = [
  { title: "Positions", icon: "trending-up", route: "/trading/positions" },
  { title: "Orders", icon: "list", route: "/trading/orders" },
  { title: "Signals", icon: "flash", route: "/trading/signals" },
  { title: "Risk", icon: "shield-checkmark", route: "/trading/risk" },
  { title: "Paper trading", icon: "document-text", route: "/trading/paper" },
  { title: "History", icon: "time", route: "/trading/history" },
  { title: "Chart", icon: "analytics-outline", route: "/trading/chart" },
];

/** A successful answer without its list is a failure, not an empty list. */
function listFrom<T>(res: ApiResponse<unknown>, rows: unknown): ApiResponse<T[]> {
  if (!res.success) return { success: false, error: res.error, message: res.message };
  return Array.isArray(rows)
    ? { success: true, data: rows as T[] }
    : { success: false, message: "The answer came back in a form this app can't read." };
}

const loadMetrics = () => tradingApi.getRiskMetrics({ enableCache: false });
const loadSignals = async () => {
  const res = await tradingApi.getActiveSignals();
  return listFrom<TradingSignal>(res, res.data?.signals);
};
const loadOpenOrders = async () => {
  const res = await tradingApi.getOrders();
  return listFrom<Order>(res, res.data?.openOrders);
};

export default function TradingDashboard() {
  const userId = useAuthStore((state) => state.user?.id);
  const loadPositions = useCallback(() => loadOwnPositions(userId), [userId]);
  const positions = useTradingLoad(loadPositions);
  const metrics = useTradingLoad(loadMetrics);
  const signals = useTradingLoad(loadSignals);
  const orders = useTradingLoad(loadOpenOrders);
  const [showOrderEntry, setShowOrderEntry] = useState(false);

  const refreshAll = () =>
    void Promise.all([positions.refresh(), metrics.refresh(), signals.refresh(), orders.refresh()]);

  return (
    <SafeAreaView style={ui.screen}>
      <ScreenHeader title="Trading" />
      <ScrollView
        contentContainerStyle={[ui.content, styles.clearOfButton]}
        refreshControl={<RefreshControl refreshing={positions.refreshing} onRefresh={refreshAll} />}
      >
        <RiskCard metrics={metrics} positions={positions} />
        <PositionsCard positions={positions} />

        <SectionTitle>Go to</SectionTitle>
        <View style={ui.row}>
          {QUICK_ACTIONS.map((action) => (
            <ActionButton
              key={action.title}
              label={action.title}
              icon={action.icon}
              variant="plain"
              onPress={() => router.push(action.route)}
            />
          ))}
        </View>

        <SignalsCard signals={signals} />
        <OrdersCard orders={orders} />
      </ScrollView>

      <TouchableOpacity
        style={styles.newOrder}
        onPress={() => setShowOrderEntry(true)}
        accessibilityRole="button"
        accessibilityLabel="New order"
      >
        <Ionicons name="add" size={28} color={theme.colors.text} />
      </TouchableOpacity>
      <OrderEntrySheet
        visible={showOrderEntry}
        onClose={() => setShowOrderEntry(false)}
        onOrderCreated={() => {
          setShowOrderEntry(false);
          refreshAll();
        }}
      />
    </SafeAreaView>
  );
}

function RiskCard({
  metrics,
  positions,
}: {
  metrics: TradingLoad<RiskMetrics>;
  positions: TradingLoad<OwnPosition[]>;
}) {
  if (metrics.status === "loading") return <LoadingState label="Checking your risk limits" />;
  // A check that could not be repeated is not a pass: an old answer may be wrong now.
  if (!metrics.data || metrics.message) {
    return (
      <Notice alert onRetry={metrics.reload}>
        {"We couldn't check your risk limits, so we don't know whether trading is blocked on your account."}
      </Notice>
    );
  }
  const m = metrics.data;
  const reasons = Array.isArray(m.blockReasons) ? m.blockReasons : [];
  // The server scores every position in its shared memory, so its heat is this
  // user's only when it counted as many positions as they hold.
  const isOwn = positions.data !== null && m.openPositions === positions.data.length;
  return (
    <>
      {m.canTrade !== true ? (
        <Notice alert>
          {`Trading is blocked. ${reasons.length ? reasons.join(". ") : "The server gave no reason."}`}
        </Notice>
      ) : null}
      {isOwn ? (
        <Card title="Risk">
          <Figure
            label="Money at risk to stop losses"
            value={
              m.portfolioHeat === null
                ? "Not measured"
                : `${percentOfRatio(m.portfolioHeat, { digits: 1 })} of ${percentOfRatio(m.maxHeat, { digits: 1 })} allowed`
            }
          />
          <Text style={ui.small}>Positions without a stop loss add nothing to this.</Text>
        </Card>
      ) : null}
    </>
  );
}

function PositionsCard({ positions }: { positions: TradingLoad<OwnPosition[]> }) {
  if (positions.status === "loading") return <LoadingState label="Loading your positions" />;
  if (positions.status === "error" || !positions.data) {
    return (
      <ErrorState
        title="We couldn't load your positions"
        message={positions.message ?? ""}
        onRetry={positions.reload}
      />
    );
  }
  const totals = totalsOf(positions.data);
  return (
    <Card title="Open positions">
      {positions.message ? (
        <Notice alert onRetry={positions.reload}>
          {"We couldn't reload your positions. These may be out of date."}
        </Notice>
      ) : null}
      {totals.count === 0 ? (
        <Text style={ui.body}>You have no open positions.</Text>
      ) : (
        <>
          <Figure label="Value of open positions" value={money(totals.marketValue)} />
          <Figure
            label="Unrealized gain or loss"
            value={money(totals.unrealizedPL, { signed: true })}
          />
          {positions.data.slice(0, 5).map((position) => (
            <Figure
              key={position.id}
              label={`${position.symbol}, ${position.side}, ${quantity(position.quantity)} shares`}
              value={`${money(position.unrealizedPL, { signed: true })} (${percentOfRatio(position.unrealizedPLPercent, { signed: true })})`}
            />
          ))}
          <Text style={ui.small}>
            At the last price stored for each position. These are not live quotes.
          </Text>
          <ActionButton
            label={totals.count > 5 ? `View all ${totals.count} positions` : "View positions"}
            variant="plain"
            onPress={() => router.push("/trading/positions")}
          />
        </>
      )}
    </Card>
  );
}

function SignalsCard({ signals }: { signals: TradingLoad<TradingSignal[]> }) {
  if (signals.status === "loading") return <LoadingState label="Loading your signals" />;
  if (!signals.data || signals.message) {
    return (
      <Notice alert onRetry={signals.reload}>
        {"We couldn't load your signals."}
      </Notice>
    );
  }
  return (
    <Card title="Active signals">
      {signals.data.length === 0 ? (
        <Text style={ui.body}>You have no active signals.</Text>
      ) : (
        <>
          {signals.data.slice(0, 3).map((signal) => (
            <Figure key={signal.id} label={signal.symbol} value={describeSide(signal)} />
          ))}
          <ActionButton
            label={`View signals (${signals.data.length})`}
            variant="plain"
            onPress={() => router.push("/trading/signals")}
          />
        </>
      )}
    </Card>
  );
}

function OrdersCard({ orders }: { orders: TradingLoad<Order[]> }) {
  if (orders.status === "loading") return <LoadingState label="Loading your open orders" />;
  if (!orders.data || orders.message) {
    return (
      <Notice alert onRetry={orders.reload}>
        {"We couldn't load your open orders. Check the Orders screen before you place another."}
      </Notice>
    );
  }
  const count = orders.data.length;
  return (
    <Card title="Open orders">
      <Text style={ui.body}>
        {count === 0
          ? "You have no open orders."
          : `You have ${count} open order${count === 1 ? "" : "s"}.`}
      </Text>
      {count > 0 ? (
        <ActionButton
          label="View open orders"
          variant="plain"
          onPress={() => router.push("/trading/orders")}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  /** Room to scroll the last card out from under the New order button. */
  clearOfButton: { paddingBottom: 100 },
  newOrder: {
    position: "absolute",
    right: theme.spacing.lg,
    bottom: theme.spacing.lg,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
});
