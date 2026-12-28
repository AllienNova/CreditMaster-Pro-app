import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { lightTheme as theme } from "../../src/constants/theme";
import { Card } from "../../src/components/Card";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { EmptyNotice } from "../../src/components/financial/EmptyNotice";
import {
  billsApi,
  monthlyCost,
  type BillItem,
} from "../../src/services/api/financial";
import { formatDay, formatLabel } from "../../src/utils/money";

/*
 * MOCK_BILLS, BillStatus and STATUS_CONFIG are gone.
 *
 * This screen showed every user a $1,500 "Rent" bill and a $125 electric bill,
 * with paid/overdue badges, and summed them into a total, a paid count and an
 * overdue count. It made no request at all. Meanwhile app/financial/bills.tsx —
 * also in the nav, as "Financial bills" — showed the user's ACTUAL bills from
 * the same endpoint this now uses. Two bills destinations, one real, one
 * invented. See docs/specs/security-findings.md SF-13.
 *
 * NO PER-BILL STATUS. paid/upcoming/overdue is payment HISTORY
 * (BillPayment.isLate), which billDetectionService exposes only through
 * getPaymentHistory — and that has no HTTP route. The adapter's own docblock in
 * services/api/financial.ts records the same conclusion for the two screens
 * fixed before this one: carry only what the endpoint truly provides, and omit
 * the rest rather than fabricate it. So the badges and the paid/overdue counts
 * are gone, not re-derived from a guess.
 */

const formatCurrency = (amount: number): string =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);

export default function BillsScreen() {
  const [bills, setBills] = useState<BillItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBills = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    const res = await billsApi.getBills();

    if (!res.success || !res.data) {
      // Not an empty list: "we could not load your bills" and "you have no
      // bills" lead a user to opposite actions.
      setError("We could not load your bills.");
      setIsLoading(false);
      return;
    }

    setBills(res.data.bills);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadBills();
  }, [loadBills]);

  // Bills come weekly, monthly and yearly, so they are brought to a month
  // before adding. One with an unknown schedule is left out, and counted.
  const costs = bills.map(monthlyCost);
  const monthlyTotal = costs.reduce<number>(
    (sum, cost) => sum + (cost ?? 0),
    0,
  );
  const uncosted = costs.filter((cost) => cost === null).length;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <ScreenHeader title="Bill Tracker" />

        {/* Summary Card */}
        {bills.length > 0 ? (
          <Card style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <View style={styles.summaryItem}>
                <Text style={styles.summaryLabel}>Monthly cost</Text>
                <Text style={styles.summaryAmount}>
                  {formatCurrency(monthlyTotal)}
                </Text>
              </View>
              <View style={styles.summaryItem}>
                <Text style={styles.summaryLabel}>Tracked</Text>
                <Text style={styles.summaryAmount}>{bills.length}</Text>
              </View>
              <View style={styles.summaryItem}>
                <Text style={styles.summaryLabel}>Auto-pay</Text>
                <Text style={styles.summaryAmount}>
                  {bills.filter((b) => b.isAutoPay).length}
                </Text>
              </View>
            </View>
            {uncosted > 0 ? (
              <Text style={styles.billCategory}>
                Bills with an unknown schedule are not in the monthly cost:{" "}
                {uncosted}.
              </Text>
            ) : null}
          </Card>
        ) : null}

        {/* Bills List */}
        {isLoading ? (
          <Card>
            <Text style={styles.billCategory}>Loading your bills...</Text>
          </Card>
        ) : error ? (
          <Card>
            <Text style={styles.billCategory}>{error}</Text>
            <TouchableOpacity
              accessibilityRole="button"
              hitSlop={12}
              onPress={loadBills}
            >
              <Text style={styles.billName}>Try again</Text>
            </TouchableOpacity>
          </Card>
        ) : bills.length === 0 ? (
          <Card>
            <EmptyNotice
              message="No bills found yet. Recurring bills from your linked accounts appear here."
              actionLabel="Link an account"
              onAction={() => router.push("/financial/accounts")}
            />
          </Card>
        ) : null}

        {bills.map((bill) => {
          return (
            <Card key={bill.id} style={styles.billCard}>
              <View style={styles.billRow}>
                <View style={styles.billIconContainer}>
                  <Ionicons
                    name="receipt-outline"
                    size={22}
                    color={theme.colors.primary}
                  />
                </View>
                <View style={styles.billContent}>
                  <Text style={styles.billName}>{bill.merchant}</Text>
                  <Text style={styles.billCategory}>
                    {[
                      formatLabel(bill.category),
                      formatDay(bill.dueDate) &&
                        `Due ${formatDay(bill.dueDate)}`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </Text>
                </View>
                <View style={styles.billRight}>
                  <Text style={styles.billAmount}>
                    {formatCurrency(bill.amount)}
                  </Text>
                  {bill.isAutoPay ? (
                    <View
                      style={[
                        styles.statusBadge,
                        { backgroundColor: "#DCFCE7" },
                      ]}
                    >
                      <Text style={[styles.statusText, { color: "#22C55E" }]}>
                        Auto-pay
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </Card>
          );
        })}

        <View style={styles.bottomSpacer} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flex: 1,
    padding: theme.spacing.md,
  },
  summaryCard: {
    marginBottom: theme.spacing.lg,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-around",
  },
  summaryItem: {
    alignItems: "center",
  },
  summaryLabel: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.xs,
  },
  summaryAmount: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  billCard: {
    marginBottom: theme.spacing.sm,
  },
  billRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  billIconContainer: {
    width: 44,
    height: 44,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.backgroundSecondary,
    justifyContent: "center",
    alignItems: "center",
  },
  billContent: {
    flex: 1,
    marginLeft: theme.spacing.md,
  },
  billName: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.text,
  },
  billCategory: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  billRight: {
    alignItems: "flex-end",
  },
  billAmount: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  statusBadge: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
    marginTop: theme.spacing.xs,
  },
  statusText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.medium,
  },
  bottomSpacer: {
    height: theme.spacing.xxl,
  },
});
