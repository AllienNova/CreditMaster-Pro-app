/**
 * Fynvita Invoices Screen
 *
 * Real-data wiring (PARITY-P2): the full billing history is fetched from the real
 * Stripe-backed web route GET /api/payment/billing (withPermission("billing:read"))
 * via subscriptionApi.getInvoices, adapted web -> mobile by mapWebInvoices.
 *
 * The former hardcoded INVOICES array (INV-001..007, with fabricated "Pro Plan -
 * December 2024" descriptions) and its fake setTimeout load were removed. Invoice
 * ids, amounts, dates, and statuses now come from real Stripe invoices; the status
 * is remapped to paid | pending | failed. When an invoice carries a real PDF link,
 * a "View PDF" action opens it through the scheme-allowlisted opener (FND-070);
 * invoices without a PDF show no action. No card data is rendered on this screen.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { lightTheme as theme } from "../../src/constants/theme";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { formatMoney } from "../../src/utils/money";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { Card } from "../../src/components/Card";
import { subscriptionApi } from "../../src/services/api/user";
import type { InvoiceStatus, InvoiceView } from "../../src/services/api/user";
import { openExternalUrl } from "../../src/utils/openExternalUrl";

const FILTERS: { key: InvoiceStatus | null; label: string }[] = [
  { key: null, label: "All" },
  { key: "paid", label: "Paid" },
  { key: "pending", label: "Pending" },
  { key: "failed", label: "Failed" },
];

function getStatusColor(status: InvoiceStatus): string {
  switch (status) {
    case "paid":
      return theme.colors.success;
    case "pending":
      return theme.colors.warning;
    case "failed":
      return theme.colors.error;
    default:
      return theme.colors.textSecondary;
  }
}

export default function InvoicesScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [invoices, setInvoices] = useState<InvoiceView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<InvoiceStatus | null>(null);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    // try/finally: a REJECTED request used to skip setLoading(false)
    // entirely, leaving a permanent spinner the user cannot escape —
    // indistinguishable from a slow network. See G-033.
    try {
      setError(null);
      const res = await subscriptionApi.getInvoices();
      if (res.success && res.data) {
        setInvoices(res.data);
      } else {
        setError(
          res.error?.message ?? "Unable to load your invoices right now.",
        );
      }
    } catch {
      setError("Unable to load your invoices right now.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadInvoices();
    setRefreshing(false);
  };

  const header = <ScreenHeader title="Invoices" subtitle="Billing history" />;

  if (loading && !invoices) {
    return (
      <ScreenLoading
        title="Invoices"
        message="Loading invoices..."
        testID="billing-invoices-loading"
      />
    );
  }

  if (error && !invoices) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        {header}
        <View style={styles.stateBlock} testID="billing-invoices-error">
          <Ionicons
            name="cloud-offline-outline"
            size={48}
            color={theme.colors.textSecondary}
          />
          <Text style={styles.stateText}>{error}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.retryButton}
            onPress={loadInvoices}
          >
            <Text style={styles.retryText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const list = invoices ?? [];
  const hasInvoices = list.length > 0;
  const filteredInvoices = filter
    ? list.filter((i) => i.status === filter)
    : list;
  const totalPaid = list
    .filter((i) => i.status === "paid")
    .reduce((sum, i) => sum + i.amount, 0);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.primary}
          />
        }
      >
        {header}

        {error ? (
          <Text style={styles.stateText} accessibilityRole="alert">
            We could not update this. These are the last invoices we loaded.
          </Text>
        ) : null}

        {!hasInvoices && (
          <View style={styles.stateBlock} testID="billing-invoices-empty">
            <Ionicons
              name="receipt-outline"
              size={48}
              color={theme.colors.textSecondary}
            />
            <Text style={styles.stateText}>No invoices yet.</Text>
          </View>
        )}

        {hasInvoices && (
          <>
            {/* Summary */}
            <Card style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryValue}>{list.length}</Text>
                  <Text style={styles.summaryLabel}>Total invoices</Text>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryItem}>
                  <Text
                    style={[
                      styles.summaryValue,
                      { color: theme.colors.success },
                    ]}
                  >
                    {formatMoney(totalPaid)}
                  </Text>
                  <Text style={styles.summaryLabel}>Total paid</Text>
                </View>
              </View>
            </Card>

            {/* Filters */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.filterRow}
            >
              {FILTERS.map(({ key, label }) => {
                const active = filter === key;
                return (
                  <TouchableOpacity
                    key={label}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    hitSlop={8}
                    style={[
                      styles.filterChip,
                      active && styles.filterChipActive,
                    ]}
                    onPress={() => setFilter(key)}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        active && styles.filterTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {filteredInvoices.length === 0 ? (
              <Text style={styles.stateText}>
                No invoices with this status.
              </Text>
            ) : null}

            {/* Invoices List */}
            <View style={styles.invoicesList}>
              {filteredInvoices.map((invoice) => {
                const statusColor = getStatusColor(invoice.status);
                const pdfUrl = invoice.pdfUrl;
                return (
                  <Card key={invoice.id} style={styles.invoiceCard}>
                    <View style={styles.invoiceHeader}>
                      <View style={styles.invoiceIdBadge}>
                        <Text style={styles.invoiceId} numberOfLines={1}>
                          {invoice.id}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.statusBadge,
                          { backgroundColor: `${statusColor}15` },
                        ]}
                      >
                        <Text
                          style={[styles.statusText, { color: statusColor }]}
                        >
                          {invoice.status}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.invoiceFooter}>
                      <Text style={styles.invoiceDate}>
                        {invoice.date || "No date"}
                      </Text>
                      <Text style={styles.invoiceAmount}>
                        {formatMoney(invoice.amount)}
                      </Text>
                    </View>
                    {pdfUrl ? (
                      <View style={styles.invoiceActions}>
                        <TouchableOpacity
                          accessibilityRole="link"
                          accessibilityLabel={`View PDF for invoice ${invoice.id}`}
                          hitSlop={12}
                          style={styles.invoiceAction}
                          onPress={() => openExternalUrl(pdfUrl)}
                          testID={`billing-invoice-pdf-${invoice.id}`}
                        >
                          <Ionicons
                            name="download-outline"
                            size={18}
                            color={theme.colors.primary}
                          />
                          <Text style={styles.actionText}>View PDF</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </Card>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scrollView: { flex: 1 },
  stateBlock: { alignItems: "center", paddingVertical: 40 },
  stateText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.md,
    textAlign: "center",
    paddingHorizontal: theme.spacing.lg,
  },
  retryButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: theme.colors.primary,
  },
  retryText: { color: "#FFFFFF", fontWeight: "600", fontSize: 14 },
  summaryCard: {
    marginHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    padding: theme.spacing.lg,
  },
  summaryRow: { flexDirection: "row", alignItems: "center" },
  summaryItem: { flex: 1, alignItems: "center" },
  summaryValue: { fontSize: 24, fontWeight: "700", color: theme.colors.text },
  summaryLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  summaryDivider: {
    width: 1,
    height: 40,
    backgroundColor: theme.colors.border,
  },
  filterRow: {
    paddingHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    marginRight: 8,
  },
  filterChipActive: { backgroundColor: theme.colors.primary },
  filterText: { fontSize: 12, color: theme.colors.textSecondary },
  filterTextActive: { color: "#fff", fontWeight: "600" },
  invoicesList: {
    paddingHorizontal: theme.spacing.lg,
    marginBottom: theme.spacing.xl,
  },
  invoiceCard: { marginBottom: theme.spacing.sm, padding: theme.spacing.md },
  invoiceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  invoiceIdBadge: {
    flex: 1,
    marginRight: 8,
    backgroundColor: theme.colors.background,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    alignSelf: "flex-start",
  },
  invoiceId: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.textSecondary,
  },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  statusText: { fontSize: 10, fontWeight: "600", textTransform: "capitalize" },
  invoiceFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
  },
  invoiceDate: { fontSize: 12, color: theme.colors.textSecondary },
  invoiceAmount: { fontSize: 16, fontWeight: "700", color: theme.colors.text },
  invoiceActions: {
    flexDirection: "row",
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  invoiceAction: {
    flexDirection: "row",
    alignItems: "center",
    marginRight: 20,
  },
  actionText: { fontSize: 13, color: theme.colors.primary, marginLeft: 4 },
});
