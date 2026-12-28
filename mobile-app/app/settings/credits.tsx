/**
 * Credits: the balance, packs to buy, and recent activity.
 *
 * GET /api/credits/balance and /history. Each can fail on its own, and a
 * failure is said, never shown as 0 credits or "no activity".
 * Buying opens a checkout in the browser. Nothing is bought until that is
 * paid, so nothing here says it was.
 */

import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { lightTheme as theme } from "../../src/constants/theme";
import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { LoadProblem } from "../../src/components/settings/LoadProblem";
import {
  selectIsLow,
  selectRemainingPercent,
  useCreditBalanceStore,
  type CreditTransaction,
} from "../../src/store/creditBalanceStore";
import { openExternalUrl } from "../../src/utils/openExternalUrl";

type CreditPackType = "starter" | "value" | "power";

/** The packs and prices the server charges (src/lib/credits). */
const PACKS: {
  type: CreditPackType;
  credits: number;
  price: string;
  perThousand: string;
}[] = [
  { type: "starter", credits: 1000, price: "$4.99", perThousand: "$4.99" },
  { type: "value", credits: 5000, price: "$19.99", perThousand: "$4.00" },
  { type: "power", credits: 15000, price: "$49.99", perThousand: "$3.33" },
];

const ACTION_LABELS: Record<string, string> = {
  signal_analysis: "Signal analysis",
  trade_execution: "Trade",
  backtest_standard: "Backtest",
  backtest_ai: "AI backtest",
  chat_message: "AI chat",
  dispute_letter_single: "Dispute letter",
  dispute_letter_all: "Dispute letters, all bureaus",
  credit_analysis: "Credit analysis",
  monthly_reset: "Monthly plan credits",
  credit_purchase: "Credits bought",
  addon_credit: "Added credits",
};

function longDate(value: string | undefined): string | null {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : null;
}

/** "-5", "+1,000", or "0" for an entry that moved nothing. */
function changeText(tx: CreditTransaction): string {
  const change = tx.creditsAdded - tx.creditsConsumed;
  return `${change > 0 ? "+" : ""}${change.toLocaleString("en-US")}`;
}

export default function CreditsScreen() {
  const {
    balance,
    error,
    transactions,
    historyLoading,
    historyError,
    fetchBalance,
    fetchHistory,
    purchasePack,
  } = useCreditBalanceStore();
  const remaining = useCreditBalanceStore(selectRemainingPercent);
  const isLow = useCreditBalanceStore(selectIsLow);
  const [purchasing, setPurchasing] = useState<CreditPackType | null>(null);
  const purchasingRef = useRef(false);

  useEffect(() => {
    void fetchBalance();
    void fetchHistory(20, 0);
  }, [fetchBalance, fetchHistory]);

  const handlePurchase = async (packType: CreditPackType) => {
    if (purchasingRef.current) return;
    purchasingRef.current = true;
    setPurchasing(packType);
    const result = await purchasePack(packType);
    const opened = result.checkoutUrl
      ? await openExternalUrl(result.checkoutUrl).catch(() => false)
      : false;
    purchasingRef.current = false;
    setPurchasing(null);

    if (opened) {
      Alert.alert(
        "Finish paying in your browser",
        "Credits are added after the payment completes. Nothing has been charged yet.",
      );
    } else {
      Alert.alert(
        "Purchase could not be started",
        "Nothing was charged. Please try again.",
      );
    }
  };

  const account = balance?.balance;
  const renews = longDate(account?.periodEnd);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Credits" />
      <ScrollView contentContainerStyle={styles.content}>
        {error ? (
          <LoadProblem
            message={
              account
                ? "We couldn't refresh your credits. The balance below may be out of date."
                : "We couldn't load your credits."
            }
            onRetry={() => void fetchBalance()}
          />
        ) : null}

        {account ? (
          <Card>
            <View accessible>
              <Text style={styles.muted}>Available credits</Text>
              <Text style={styles.balance}>
                {account.creditBalance.toLocaleString("en-US")}
              </Text>
            </View>
            {[
              ["Plan allowance", account.subscriptionAllowance],
              ["Used this period", account.usedThisPeriod],
              ["Bought", account.purchasedCredits],
            ].map(([label, value]) =>
              typeof value === "number" ? (
                <View key={label} style={styles.statRow} accessible>
                  <Text style={styles.muted}>{label}</Text>
                  <Text style={styles.statValue}>
                    {value.toLocaleString("en-US")}
                  </Text>
                </View>
              ) : null,
            )}
            <Text style={styles.muted}>
              {remaining}% left this period
              {renews ? `. Plan credits renew on ${renews}` : ""}
            </Text>
            {isLow ? (
              <View style={styles.low}>
                <Ionicons
                  name="warning-outline"
                  size={18}
                  color={theme.colors.text}
                />
                <Text style={styles.lowText}>Running low on credits</Text>
              </View>
            ) : null}
          </Card>
        ) : !error ? (
          <Card>
            <ActivityIndicator
              color={theme.colors.primary}
              accessibilityLabel="Loading your credits"
            />
          </Card>
        ) : null}

        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Buy credits
        </Text>
        {PACKS.map((pack) => (
          <Card key={pack.type} style={styles.pack}>
            <View style={styles.packText} accessible>
              <Text style={styles.packCredits}>
                {pack.credits.toLocaleString("en-US")} credits
              </Text>
              <Text style={styles.muted}>
                {pack.price} ({pack.perThousand} per 1,000)
              </Text>
            </View>
            <Button
              title="Buy"
              accessibilityLabel={`Buy ${pack.credits.toLocaleString("en-US")} credits for ${pack.price}`}
              accessibilityHint="Opens checkout in your browser"
              loading={purchasing === pack.type}
              disabled={purchasing !== null && purchasing !== pack.type}
              onPress={() => void handlePurchase(pack.type)}
            />
          </Card>
        ))}
        <Text style={styles.muted}>You pay in your browser.</Text>

        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Recent activity
        </Text>
        {historyError ? (
          <LoadProblem
            message="We couldn't load your credit activity."
            onRetry={() => void fetchHistory(20, 0)}
          />
        ) : transactions.length > 0 ? (
          <Card>
            {transactions.map((tx) => (
              <View key={tx.id} style={styles.txRow} accessible>
                <View style={styles.packText}>
                  <Text style={styles.txAction}>
                    {ACTION_LABELS[tx.actionType] ??
                      tx.actionType.replace(/_/g, " ")}
                  </Text>
                  <Text style={styles.muted}>
                    {longDate(tx.createdAt) ?? "Date not available"}
                  </Text>
                </View>
                <Text style={styles.statValue}>{changeText(tx)}</Text>
              </View>
            ))}
          </Card>
        ) : (
          <Card>
            <Text accessibilityLiveRegion="polite" style={styles.muted}>
              {historyLoading
                ? "Loading your credit activity…"
                : "No credit activity yet."}
            </Text>
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 16, paddingBottom: 40 },
  muted: { fontSize: 13, lineHeight: 19, color: theme.colors.textSecondary },
  balance: {
    fontSize: 32,
    fontWeight: "700",
    color: theme.colors.text,
    marginBottom: 8,
  },
  statRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
  },
  statValue: { fontSize: 15, fontWeight: "600", color: theme.colors.text },
  low: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.warning,
  },
  lowText: { fontSize: 14, fontWeight: "500", color: theme.colors.text },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: theme.colors.text,
    marginTop: 24,
    marginBottom: 12,
  },
  pack: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  packText: { flex: 1, marginRight: 12 },
  packCredits: { fontSize: 16, fontWeight: "600", color: theme.colors.text },
  txRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 52,
    paddingVertical: 6,
  },
  txAction: { fontSize: 15, color: theme.colors.text },
});
