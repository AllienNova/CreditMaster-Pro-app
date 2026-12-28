/**
 * Billing: the plan, the saved card and past payments, all from Stripe through
 * GET /api/payment/billing.
 *
 * Loading, could not load, and nothing on file are three different sentences.
 * Nothing here is filled in: a missing plan name, date or card detail says so
 * or is left out (SF-12, FND-016/017).
 *
 * There is no add, remove or set-default control: no route does any of them.
 * Changing or cancelling the plan lives on /billing/subscription.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme as theme } from "../../src/constants/theme";
import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { LoadProblem } from "../../src/components/settings/LoadProblem";
import {
  subscriptionApi,
  type BillingSettings,
  type InvoiceView,
} from "../../src/services/api/user";
import { openExternalUrl } from "../../src/utils/openExternalUrl";

const STATUS_LABELS: Record<InvoiceView["status"], string> = {
  paid: "Paid",
  pending: "Pending",
  failed: "Not paid",
};

/** "2027-01-15" as "Jan 15, 2027". The dates arrive as UTC days. */
function longDate(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function BillingSettingsScreen() {
  const [billing, setBilling] = useState<BillingSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadBilling = useCallback(async () => {
    setIsLoading(true);
    const res = await subscriptionApi.getBillingSettings();
    setBilling(res.success && res.data ? res.data : null);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  const openInvoice = async (url: string) => {
    const opened = await openExternalUrl(url).catch(() => false);
    if (!opened) {
      Alert.alert(
        "Could not open the invoice",
        "Your browser did not open. Please try again.",
      );
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader title="Billing" />
      <ScrollView contentContainerStyle={styles.content}>
        {isLoading ? (
          <Card>
            <Text accessibilityLiveRegion="polite" style={styles.emptyText}>
              Loading your billing details…
            </Text>
          </Card>
        ) : !billing ? (
          <LoadProblem
            message="We could not load your billing details."
            onRetry={() => void loadBilling()}
          />
        ) : (
          <>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              Plan
            </Text>
            <Card>
              <Text style={styles.planName}>
                {billing.planName
                  ? `${billing.planName} plan`
                  : "Plan name not available"}
              </Text>
              {billing.nextBilling ? (
                <Text style={styles.detail}>
                  {billing.cancelAtPeriodEnd
                    ? `Cancelled. You keep access until ${longDate(billing.nextBilling)}.`
                    : `Renews on ${longDate(billing.nextBilling)}`}
                </Text>
              ) : null}
            </Card>

            <Text accessibilityRole="header" style={styles.sectionTitle}>
              Payment method
            </Text>
            <Card>
              {billing.paymentMethods.length === 0 ? (
                <Text style={styles.emptyText}>No card on file.</Text>
              ) : (
                billing.paymentMethods.map((method) => (
                  <View key={method.id} style={styles.methodRow} accessible>
                    <Ionicons
                      name="card"
                      size={22}
                      color={theme.colors.textSecondary}
                    />
                    <View style={styles.methodInfo}>
                      <Text
                        style={styles.methodName}
                        accessibilityLabel={`${method.brand} card ending in ${method.last4}`}
                      >
                        {method.brand} •••• {method.last4}
                      </Text>
                      {method.expiry ? (
                        <Text style={styles.detail}>
                          Expires {method.expiry}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ))
              )}
              <Text style={styles.detail}>
                Cards can&apos;t be added or changed in the app. A card is saved
                when you pay at checkout.
              </Text>
            </Card>

            <Text accessibilityRole="header" style={styles.sectionTitle}>
              Billing history
            </Text>
            <Card>
              {billing.invoices.length === 0 ? (
                <Text style={styles.emptyText}>No payments yet.</Text>
              ) : (
                billing.invoices.map((invoice) => {
                  const { pdfUrl } = invoice;
                  const date = invoice.date
                    ? longDate(invoice.date)
                    : "Date not available";
                  return (
                    <View key={invoice.id} style={styles.invoiceRow}>
                      <View style={styles.invoiceInfo} accessible>
                        <Text style={styles.invoiceDate}>{date}</Text>
                        <Text style={styles.detail}>
                          ${invoice.amount.toFixed(2)} ·{" "}
                          {STATUS_LABELS[invoice.status]}
                        </Text>
                      </View>
                      {pdfUrl ? (
                        <TouchableOpacity
                          style={styles.invoiceLink}
                          onPress={() => void openInvoice(pdfUrl)}
                          accessibilityRole="link"
                          accessibilityLabel={`Open invoice, ${date}`}
                          accessibilityHint="Opens in your browser"
                        >
                          <Text style={styles.linkText}>Open</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  );
                })
              )}
            </Card>
          </>
        )}

        <Button
          title="Manage plan"
          accessibilityHint="See plans, change your plan or cancel"
          onPress={() => router.push("/billing/subscription")}
          style={{ marginTop: theme.spacing.lg }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingBottom: 40 },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
    marginTop: theme.spacing.md,
  },
  emptyText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    paddingVertical: 8,
  },
  detail: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 4 },
  planName: { fontSize: 18, fontWeight: "600", color: theme.colors.text },
  methodRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
  },
  methodInfo: { flex: 1, marginLeft: 12 },
  methodName: { fontSize: 15, fontWeight: "500", color: theme.colors.text },
  invoiceRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingVertical: 6,
  },
  invoiceInfo: { flex: 1 },
  invoiceDate: { fontSize: 15, color: theme.colors.text },
  invoiceLink: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  linkText: {
    fontSize: 14,
    fontWeight: "600",
    color: theme.colors.primaryDark,
  },
});
