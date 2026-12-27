/**
 * Paper Trading Screen
 *
 * Practice trading with virtual money. Everything shown is what the paper
 * engine returned: the account, its positions at current prices, and its
 * orders. When a request fails the screen says so; it never fills the gap
 * with a number. (It used to show $100,000 on every load: the account it read
 * has no balance or equity fields, and positions and orders were never
 * fetched.)
 */

import React, { useEffect, useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { lightTheme as theme } from "../../src/constants/theme";
import { useTradingStore } from "../../src/store/tradingStore";
import { OrderEntrySheet } from "../../src/components/trading/OrderEntrySheet";
import {
  OPEN_PAPER_ORDER_STATUSES,
  type PaperAccount,
  type PaperPosition,
  type PaperOrder,
} from "../../src/services/api/trading";

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

const formatCurrency = (amount: number, showSign = false): string => {
  const sign = showSign ? (amount >= 0 ? "+" : "-") : amount < 0 ? "-" : "";
  return `${sign}$${Math.abs(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

/** `percent` is already a percentage, as the engine sends it: 5 means 5%. */
const formatPercent = (percent: number): string => {
  const sign = percent >= 0 ? "+" : "";
  return `${sign}${percent.toFixed(2)}%`;
};

const isOpenOrder = (order: PaperOrder): boolean =>
  OPEN_PAPER_ORDER_STATUSES.includes(order.status);

// ============================================================================
// COMPONENTS
// ============================================================================

function AccountCard({
  account,
  onReset,
  busy,
  updating,
}: {
  account: PaperAccount;
  onReset: () => void;
  busy: boolean;
  updating: boolean;
}) {
  const totalPL = account.totalValue - account.initialBalance;
  const totalPLPercent =
    account.initialBalance > 0 ? (totalPL / account.initialBalance) * 100 : null;
  const plColor = totalPL >= 0 ? theme.colors.success : theme.colors.error;

  return (
    <View style={styles.accountCard}>
      <View style={styles.accountHeader}>
        <View style={styles.accountBadge}>
          <Ionicons
            name="school-outline"
            size={16}
            color={theme.colors.primary}
          />
          <Text style={styles.accountBadgeText}>Paper Trading</Text>
        </View>
        <TouchableOpacity
          style={styles.resetButton}
          onPress={onReset}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Reset paper account"
          accessibilityState={{ disabled: busy }}
        >
          <Ionicons name="refresh-outline" size={16} color={theme.colors.warning} />
          <Text style={styles.resetButtonText}>Reset</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.accountEquity}>
        <Text style={styles.accountEquityLabel}>Account Value</Text>
        <Text style={styles.accountEquityValue}>
          {formatCurrency(account.totalValue)}
        </Text>
        <View style={styles.accountPL}>
          <Text style={[styles.accountPLValue, { color: plColor }]}>
            {formatCurrency(totalPL, true)}
            {totalPLPercent === null ? "" : ` (${formatPercent(totalPLPercent)})`}
          </Text>
        </View>
        <Text style={styles.accountNote}>
          Since you started with {formatCurrency(account.initialBalance)}. As
          of your last trade; positions below are at current prices.
        </Text>
        {updating && <Text style={styles.accountNote}>Updating…</Text>}
      </View>

      <View style={styles.accountStats}>
        <View style={styles.accountStatItem}>
          <Text style={styles.accountStatLabel}>Cash Balance</Text>
          <Text style={styles.accountStatValue}>
            {formatCurrency(account.cashBalance)}
          </Text>
        </View>
        <View style={styles.accountStatDivider} />
        <View style={styles.accountStatItem}>
          <Text style={styles.accountStatLabel}>Buying Power</Text>
          <Text style={styles.accountStatValue}>
            {formatCurrency(account.buyingPower)}
          </Text>
        </View>
      </View>
    </View>
  );
}

function PaperPositionCard({
  position,
  onClose,
  busy,
}: {
  position: PaperPosition;
  onClose: (positionId: string) => void;
  busy: boolean;
}) {
  const plColor =
    position.unrealizedPL >= 0 ? theme.colors.success : theme.colors.error;
  const sideColor =
    position.side === "long" ? theme.colors.success : theme.colors.error;

  const handleClose = () => {
    Alert.alert(
      "Close Position",
      `Close ${position.quantity} shares of ${position.symbol} at market price?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Close Position",
          style: "destructive",
          onPress: () => onClose(position.id),
        },
      ],
    );
  };

  return (
    <View style={styles.positionCard}>
      <View style={styles.positionHeader}>
        <View style={styles.positionSymbolContainer}>
          <Text style={styles.positionSymbol}>{position.symbol}</Text>
          <View style={[styles.sideBadge, { backgroundColor: `${sideColor}20` }]}>
            <Text style={[styles.sideBadgeText, { color: sideColor }]}>
              {position.side.toUpperCase()}
            </Text>
          </View>
        </View>
        <View style={styles.positionPL}>
          <Text style={[styles.positionPLValue, { color: plColor }]}>
            {formatCurrency(position.unrealizedPL, true)}
          </Text>
          <Text style={[styles.positionPLPercent, { color: plColor }]}>
            {formatPercent(position.unrealizedPLPercent)}
          </Text>
        </View>
      </View>

      <View style={styles.positionDetails}>
        <View style={styles.positionDetailItem}>
          <Text style={styles.positionDetailLabel}>Qty</Text>
          <Text style={styles.positionDetailValue}>{position.quantity}</Text>
        </View>
        <View style={styles.positionDetailItem}>
          <Text style={styles.positionDetailLabel}>Entry</Text>
          <Text style={styles.positionDetailValue}>
            {formatCurrency(position.avgEntryPrice)}
          </Text>
        </View>
        <View style={styles.positionDetailItem}>
          <Text style={styles.positionDetailLabel}>Current</Text>
          <Text style={styles.positionDetailValue}>
            {formatCurrency(position.currentPrice)}
          </Text>
        </View>
        <View style={styles.positionDetailItem}>
          <Text style={styles.positionDetailLabel}>Value</Text>
          <Text style={styles.positionDetailValue}>
            {formatCurrency(position.marketValue)}
          </Text>
        </View>
      </View>

      <TouchableOpacity
        style={styles.closePositionButton}
        onPress={handleClose}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`Close ${position.symbol} position`}
        accessibilityState={{ disabled: busy }}
      >
        <Ionicons name="close-circle-outline" size={18} color={theme.colors.error} />
        <Text style={styles.closePositionButtonText}>Close Position</Text>
      </TouchableOpacity>
    </View>
  );
}

// `!= null`: an absent price may arrive as null, which must not read as $0.00.
function orderPriceText(order: PaperOrder): string {
  if (order.filledAvgPrice != null && order.filledQty > 0) {
    return ` · filled at ${formatCurrency(order.filledAvgPrice)}`;
  }
  return order.limitPrice != null
    ? ` · limit ${formatCurrency(order.limitPrice)}`
    : " · market";
}

function PaperOrderCard({
  order,
  onCancel,
  busy,
}: {
  order: PaperOrder;
  onCancel: (orderId: string) => void;
  busy: boolean;
}) {
  const open = isOpenOrder(order);
  const statusColor =
    order.status === "filled"
      ? theme.colors.success
      : open
        ? theme.colors.warning
        : theme.colors.error;
  const sideColor =
    order.side === "buy" ? theme.colors.success : theme.colors.error;

  const handleCancel = () => {
    Alert.alert(
      "Cancel Order",
      `Cancel this ${order.side} order for ${order.symbol}?`,
      [
        { text: "No", style: "cancel" },
        {
          text: "Yes, Cancel",
          style: "destructive",
          onPress: () => onCancel(order.id),
        },
      ],
    );
  };

  return (
    <View style={styles.orderCard}>
      <View style={styles.orderHeader}>
        <View style={styles.orderSymbolContainer}>
          <Text style={styles.orderSymbol}>{order.symbol}</Text>
          <View style={[styles.orderSideBadge, { backgroundColor: `${sideColor}20` }]}>
            <Text style={[styles.orderSideBadgeText, { color: sideColor }]}>
              {order.side.toUpperCase()}
            </Text>
          </View>
        </View>
        <View style={[styles.orderStatusBadge, { backgroundColor: `${statusColor}20` }]}>
          <Text style={[styles.orderStatusText, { color: statusColor }]}>
            {order.status.toUpperCase()}
          </Text>
        </View>
      </View>

      <View style={styles.orderDetails}>
        <Text style={styles.orderDetailText}>
          {order.type.toUpperCase()} · {order.quantity} shares
          {orderPriceText(order)}
        </Text>
      </View>

      {open && (
        <TouchableOpacity
          style={styles.cancelOrderButton}
          onPress={handleCancel}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={`Cancel ${order.symbol} order`}
          accessibilityState={{ disabled: busy }}
        >
          <Ionicons name="close-circle-outline" size={16} color={theme.colors.error} />
          <Text style={styles.cancelOrderButtonText}>Cancel</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

/** A whole-screen state: an icon, a title, a sentence and one action. */
function ScreenState({
  icon,
  title,
  message,
  action,
  onAction,
  busy = false,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  message: string;
  action: string;
  onAction: () => void;
  busy?: boolean;
}) {
  return (
    <View style={styles.emptyState}>
      <Ionicons name={icon} size={64} color={theme.colors.textSecondary} />
      <Text style={styles.emptyStateTitle}>{title}</Text>
      <Text style={styles.emptyStateText}>{message}</Text>
      <TouchableOpacity
        style={styles.emptyStateButton}
        onPress={onAction}
        disabled={busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
      >
        <Text style={styles.emptyStateButtonText}>{action}</Text>
      </TouchableOpacity>
    </View>
  );
}

/** Why one list could not load; the rest of the screen still stands. */
function ListError({ message }: { message: string }) {
  return (
    <View style={styles.listError} accessibilityRole="alert">
      <Ionicons name="alert-circle-outline" size={20} color={theme.colors.error} />
      <Text style={styles.listErrorText}>
        {message} Pull down to try again.
      </Text>
    </View>
  );
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export default function PaperTradingScreen() {
  const [showOrderEntry, setShowOrderEntry] = useState(false);
  const [activeTab, setActiveTab] = useState<"positions" | "orders">(
    "positions",
  );
  const [refreshing, setRefreshing] = useState(false);

  const {
    paperAccount,
    paperPositions,
    paperOrders,
    paperStatus,
    paperError,
    paperPositionsError,
    paperOrdersError,
    paperNotices,
    paperActionPending,
    loadPaperTrading,
    refreshPaperTrading,
    createPaperAccount,
    resetPaperAccount,
    closePaperPosition,
    cancelPaperOrder,
    dismissPaperNotice,
  } = useTradingStore();

  useEffect(() => {
    loadPaperTrading();
  }, [loadPaperTrading]);

  // A refresh the user asked for replaces a refusal or a failed reload with
  // the account as it now stands, once that account has loaded. A warning
  // that an action may have gone through stays until dismissed.
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshPaperTrading();
    } finally {
      setRefreshing(false);
    }
  }, [refreshPaperTrading]);

  // The account on screen is the last one the server returned; during a
  // refresh it stays up, and a failed load or a missing account replaces it.
  const account =
    paperStatus === "ready" || paperStatus === "loading" ? paperAccount : null;

  const handleReset = () => {
    if (!account) return;
    Alert.alert(
      "Reset Paper Account",
      `This closes every position, deletes your orders and trades, and sets your cash back to ${formatCurrency(account.initialBalance)}. Continue?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset Account",
          style: "destructive",
          onPress: () => {
            void resetPaperAccount();
          },
        },
      ],
    );
  };

  const renderPositions = () => {
    if (paperPositionsError) return <ListError message={paperPositionsError} />;
    if (paperPositions.length === 0) {
      return (
        <ScreenState
          icon="analytics-outline"
          title="No Positions"
          message="Place an order to open your first paper position."
          action="Place Order"
          onAction={() => setShowOrderEntry(true)}
        />
      );
    }
    return (
      <View style={styles.listContainer}>
        {paperPositions.map((position) => (
          <PaperPositionCard
            key={position.id}
            position={position}
            onClose={closePaperPosition}
            busy={paperActionPending}
          />
        ))}
      </View>
    );
  };

  const renderOrders = () => {
    if (paperOrdersError) return <ListError message={paperOrdersError} />;
    if (paperOrders.length === 0) {
      return (
        <ScreenState
          icon="document-text-outline"
          title="No Orders"
          message="You haven't placed any paper orders yet."
          action="Place Order"
          onAction={() => setShowOrderEntry(true)}
        />
      );
    }
    return (
      <View style={styles.listContainer}>
        {paperOrders.map((order) => (
          <PaperOrderCard
            key={order.id}
            order={order}
            onCancel={cancelPaperOrder}
            busy={paperActionPending}
          />
        ))}
      </View>
    );
  };

  // What the actions left to say: one did not go through, may have, or did
  // but could not be shown. Shown in every state, a failed reload included:
  // an unconfirmed close or order must not disappear behind "Couldn't load".
  // The role sits on the message: on a container it is ignored, and making the
  // container one element would hide the Dismiss button from screen readers.
  const actionBanner = paperNotices.map((notice) => (
    <View key={notice.id} style={styles.actionError} accessibilityLiveRegion="polite">
      <Text style={styles.actionErrorText} accessibilityRole="alert">
        {notice.message}
      </Text>
      <TouchableOpacity
        onPress={() => dismissPaperNotice(notice.id)}
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
      >
        <Ionicons name="close" size={18} color={theme.colors.error} />
      </TouchableOpacity>
    </View>
  ));

  const renderBody = () => {
    if (paperStatus === "error") {
      return (
        <View>
          {actionBanner}
          <ScreenState
            icon="cloud-offline-outline"
            title="Couldn't load paper trading"
            message={paperError ?? "Couldn't load your paper trading account."}
            action="Try Again"
            onAction={() => {
              void refreshPaperTrading();
            }}
          />
        </View>
      );
    }
    if (paperStatus === "missing") {
      return (
        <View>
          {actionBanner}
          <ScreenState
            icon="school-outline"
            title="No paper account yet"
            message="Practice trading with virtual money. No real funds at risk."
            action={paperActionPending ? "Opening…" : "Open a Paper Account"}
            onAction={() => {
              void createPaperAccount();
            }}
            busy={paperActionPending}
          />
        </View>
      );
    }
    if (!account) {
      return (
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading paper account...</Text>
        </View>
      );
    }

    return (
      <View>
        {actionBanner}

        <AccountCard
          account={account}
          onReset={handleReset}
          busy={paperActionPending}
          updating={paperStatus === "loading" && !refreshing}
        />

        <View style={styles.infoBanner}>
          <Ionicons
            name="information-circle-outline"
            size={20}
            color={theme.colors.info}
          />
          <Text style={styles.infoBannerText}>
            Practice trading with virtual money. No real funds at risk.
          </Text>
        </View>

        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tab, activeTab === "positions" && styles.tabActive]}
            onPress={() => setActiveTab("positions")}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === "positions" }}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "positions" && styles.tabTextActive,
              ]}
            >
              Positions{paperPositionsError ? "" : ` (${paperPositions.length})`}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === "orders" && styles.tabActive]}
            onPress={() => setActiveTab("orders")}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === "orders" }}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "orders" && styles.tabTextActive,
              ]}
            >
              Orders{paperOrdersError ? "" : ` (${paperOrders.length})`}
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === "positions" ? renderPositions() : renderOrders()}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          title: "Paper Trading",
          headerRight: account
            ? () => (
                <TouchableOpacity
                  style={styles.headerButton}
                  onPress={() => setShowOrderEntry(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Place paper order"
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={24}
                    color={theme.colors.primary}
                  />
                </TouchableOpacity>
              )
            : undefined,
        }}
      />

      <ScrollView
        style={styles.scrollView}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {renderBody()}
      </ScrollView>

      {account && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => setShowOrderEntry(true)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Place paper order"
        >
          <Ionicons name="add" size={28} color="#FFFFFF" />
        </TouchableOpacity>
      )}

      {/* The store reloads after an order, and shows any doubt about it here. */}
      {account && (
        <OrderEntrySheet
          visible={showOrderEntry}
          onClose={() => setShowOrderEntry(false)}
          isPaperTrading
        />
      )}
    </View>
  );
}

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  headerButton: {
    padding: 8,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 100,
  },
  accountCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    borderWidth: 2,
    borderColor: theme.colors.primary,
  },
  accountHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  accountBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: `${theme.colors.primary}15`,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 6,
  },
  accountBadgeText: {
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.primary,
  },
  resetButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#FEF3C7",
    borderRadius: 16,
    gap: 4,
  },
  resetButtonText: {
    fontSize: 13,
    fontWeight: "500",
    color: "#F59E0B",
  },
  accountEquity: {
    alignItems: "center",
    marginBottom: 20,
  },
  accountEquityLabel: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
  accountEquityValue: {
    fontSize: 36,
    fontWeight: "700",
    color: theme.colors.text,
  },
  accountPL: {
    marginTop: 4,
  },
  accountPLValue: {
    fontSize: 16,
    fontWeight: "600",
  },
  accountStats: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  accountStatItem: {
    flex: 1,
    alignItems: "center",
  },
  accountStatLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
  accountStatValue: {
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.text,
  },
  accountStatDivider: {
    width: 1,
    height: 32,
    backgroundColor: theme.colors.border,
  },
  infoBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#EFF6FF",
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
    gap: 8,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 13,
    color: "#3B82F6",
  },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: 8,
  },
  tabActive: {
    backgroundColor: theme.colors.primary,
  },
  tabText: {
    fontSize: 14,
    fontWeight: "500",
    color: theme.colors.textSecondary,
  },
  tabTextActive: {
    color: "#FFFFFF",
  },
  centerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingTop: 60,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: theme.colors.textSecondary,
  },
  emptyState: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingTop: 40,
    paddingHorizontal: 32,
  },
  emptyStateTitle: {
    fontSize: 20,
    fontWeight: "600",
    color: theme.colors.text,
    marginTop: 16,
  },
  emptyStateText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    textAlign: "center",
    marginTop: 8,
  },
  emptyStateButton: {
    marginTop: 24,
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: theme.colors.primary,
    borderRadius: 8,
  },
  emptyStateButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  listContainer: {
    gap: 12,
  },
  positionCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 16,
  },
  positionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  positionSymbolContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  positionSymbol: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.colors.text,
  },
  sideBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  sideBadgeText: {
    fontSize: 11,
    fontWeight: "600",
  },
  positionPL: {
    alignItems: "flex-end",
  },
  positionPLValue: {
    fontSize: 16,
    fontWeight: "700",
  },
  positionPLPercent: {
    fontSize: 13,
    marginTop: 2,
  },
  positionDetails: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: theme.colors.background,
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  positionDetailItem: {
    alignItems: "center",
  },
  positionDetailLabel: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
  positionDetailValue: {
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.text,
  },
  closePositionButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    backgroundColor: "#FEE2E2",
    borderRadius: 8,
  },
  closePositionButtonText: {
    fontSize: 14,
    fontWeight: "500",
    color: "#EF4444",
  },
  orderCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 16,
  },
  orderHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  orderSymbolContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  orderSymbol: {
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.text,
  },
  orderSideBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  orderSideBadgeText: {
    fontSize: 11,
    fontWeight: "600",
  },
  orderStatusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  orderStatusText: {
    fontSize: 11,
    fontWeight: "600",
  },
  orderDetails: {
    marginBottom: 8,
  },
  orderDetailText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  cancelOrderButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    backgroundColor: "#FEE2E2",
    borderRadius: 6,
  },
  cancelOrderButtonText: {
    fontSize: 13,
    fontWeight: "500",
    color: "#EF4444",
  },
  fab: {
    position: "absolute",
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.primary,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  accountNote: {
    marginTop: 6,
    fontSize: 12,
    color: theme.colors.textSecondary,
    textAlign: "center",
  },
  actionError: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    marginBottom: 16,
    borderRadius: 8,
    backgroundColor: `${theme.colors.error}15`,
  },
  actionErrorText: {
    flex: 1,
    fontSize: 13,
    color: theme.colors.error,
  },
  listError: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 16,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
  },
  listErrorText: {
    flex: 1,
    fontSize: 14,
    color: theme.colors.text,
  },
});
