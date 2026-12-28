/**
 * Fynvita Bills & Payments Screen
 *
 * Real-data wiring (PARITY-P2): renders the user's real recurring bills from
 * GET /api/financial/bills (withPermission "financial:read") via billsApi.getBills,
 * adapted web -> mobile by mapWebBill (BillItem: merchant / amount / dueDate /
 * category / isAutoPay). Fetch on mount with honest inline loading / error+retry /
 * empty states and pull-to-refresh.
 *
 * The former hardcoded MOCK_BILLS array and its silent catch-fallback were removed:
 * on a failed fetch the screen shows an honest error + retry, never fabricated bills.
 * A per-bill "paid" status and the hardcoded calendar dots ([8,10,12,15,20]) were
 * also removed. Whether a bill is PAID is payment history (BillPayment.isLate in
 * src/lib/financial/types/bill.types.ts), which no HTTP route exposes — it has no
 * honest source, so it is omitted rather than invented. The only per-bill status
 * shown is derived from the real nextDueDate (upcoming / due_soon / overdue), and the
 * calendar dots are derived from real due dates.
 */

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenError } from "../../src/components/ScreenError";
import { lightTheme as theme } from "../../src/constants/theme";
import { formatLabel, formatMoney } from "../../src/utils/money";
import { ScreenLoading } from "../../src/components/ScreenLoading";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { Card } from "../../src/components/Card";
import { billsApi, monthlyCost } from "../../src/services/api/financial";
import type { BillItem } from "../../src/services/api/financial";
import { toArray } from "../../src/store/toArray";

// Status derived from the real nextDueDate. There is intentionally no "paid":
// payment history is not exposed over HTTP, so it has no honest source.
type DerivedStatus = "upcoming" | "due_soon" | "overdue";

// Ionicons keyed by the real BillCategory enum (snake_case) from
// src/lib/financial/types/bill.types.ts. An unknown/empty category falls back to a
// neutral receipt icon — this maps a real value to a glyph, it never invents data.
const CATEGORY_ICONS: Record<string, string> = {
  utilities: "flash",
  rent: "home",
  mortgage: "home",
  insurance: "shield",
  subscription: "card",
  loan: "cash",
  credit_card: "card",
  phone: "phone-portrait",
  internet: "wifi",
  streaming: "tv",
  other: "receipt",
};

// We know when a bill was due, not whether it was paid.
const FILTERS = ["all", "upcoming", "due_soon", "overdue"] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABELS: Record<Filter, string> = {
  all: "All",
  upcoming: "Upcoming",
  due_soon: "Due soon",
  overdue: "Date passed",
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MS_PER_DAY = 1000 * 60 * 60 * 24;

interface DisplayBill {
  id: string;
  merchant: string;
  amount: number;
  dueLabel: string;
  dueDate: Date | null;
  category: string;
  autoPay: boolean;
  status: DerivedStatus;
  icon: string;
}

// dueDate arrives as an ISO string (or "" when the record has no due date).
// Returns null for a missing/unparseable value rather than an Invalid Date.
function parseDueDate(iso: string): Date | null {
  if (!iso) return null;
  // A due date is a day, sent as UTC midnight: new Date() would show the day
  // before anywhere west of Greenwich.
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  const d = new Date(year, month - 1, day);
  return Number.isNaN(d.getTime()) ? null : d;
}

function daysUntilDue(due: Date | null, now: number): number | null {
  if (!due) return null;
  return Math.ceil((due.getTime() - now) / MS_PER_DAY);
}

function statusFor(daysUntil: number | null): DerivedStatus {
  if (daysUntil === null) return "upcoming";
  if (daysUntil < 0) return "overdue";
  if (daysUntil <= 3) return "due_soon";
  return "upcoming";
}

function formatDueLabel(due: Date | null): string {
  if (!due) return "No due date";
  return due.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// category is a snake_case enum (credit_card, ...); show it with spaces. This only
// reformats the real value — it never invents one.
function formatCategory(category: string): string {
  return formatLabel(category);
}

function toDisplayBill(b: BillItem, now: number): DisplayBill {
  const dueDate = parseDueDate(b.dueDate);
  return {
    id: b.id,
    merchant: b.merchant,
    amount: b.amount,
    dueLabel: formatDueLabel(dueDate),
    dueDate,
    category: b.category,
    autoPay: b.isAutoPay,
    status: statusFor(daysUntilDue(dueDate, now)),
    icon: CATEGORY_ICONS[b.category] ?? "receipt",
  };
}

export default function BillsScreen() {
  const [selectedFilter, setSelectedFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bills, setBills] = useState<BillItem[]>([]);

  const fetchBills = useCallback(async () => {
    const res = await billsApi.getBills();
    if (res.success && res.data) {
      setBills(toArray<BillItem>(res?.data?.bills));
      setError(null);
    } else {
      setError("We could not load your bills.");
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    // try/finally: a REJECTED request used to skip setLoading(false)
    // entirely, leaving a permanent spinner the user cannot escape —
    // indistinguishable from a slow network. See G-033.
    try {
      await fetchBills();
    } finally {
      setLoading(false);
    }
  }, [fetchBills]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchBills();
    setRefreshing(false);
  };

  // Derived once per fetch (bills change). `now` is captured at compute time so the
  // status buckets are stable within a render pass.
  const displayBills = useMemo<DisplayBill[]>(() => {
    const now = Date.now();
    return bills.map((b) => toDisplayBill(b, now));
  }, [bills]);

  // Calendar dots come from the real due dates that fall inside the 14-day window,
  // not a hardcoded set of days.
  const calendarDays = useMemo(() => {
    const dueKeys = new Set(
      displayBills
        .map((b) => b.dueDate)
        .filter((d): d is Date => d !== null)
        .map((d) => d.toDateString()),
    );
    return Array.from({ length: 14 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() + i);
      return {
        day: date.getDate(),
        weekday: WEEKDAYS[date.getDay()],
        hasBill: dueKeys.has(date.toDateString()),
      };
    });
  }, [displayBills]);

  const filteredBills =
    selectedFilter === "all"
      ? displayBills
      : displayBills.filter((b) => b.status === selectedFilter);

  // Weekly to yearly schedules are brought to a month before adding.
  const monthlyTotal = bills.reduce((sum, b) => sum + (monthlyCost(b) ?? 0), 0);
  const uncosted = bills.filter((b) => monthlyCost(b) === null).length;
  const dueSoon = displayBills.filter((b) => b.status === "due_soon").length;
  const autoPayCount = displayBills.filter((b) => b.autoPay).length;

  const getStatusColor = (status: DerivedStatus) => {
    switch (status) {
      case "due_soon":
        return "#F59E0B";
      case "overdue":
        return "#EF4444";
      default:
        return theme.colors.textSecondary;
    }
  };

  const getStatusLabel = (status: DerivedStatus) => {
    switch (status) {
      case "due_soon":
        return "Due soon";
      case "overdue":
        return "Date passed";
      default:
        return "Upcoming";
    }
  };

  if (loading && bills.length === 0) {
    return (
      <ScreenLoading
        title="Bills"
        message="Loading your bills..."
        testID="financial-bills-loading"
      />
    );
  }

  if (error && bills.length === 0) {
    return (
      <ScreenError
        title="Bills"
        message={error}
        onRetry={load}
        testID="financial-bills-error"
      />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[theme.colors.primary]}
          />
        }
      >
        {/* Header */}
        <ScreenHeader title="Bills" />

        {/* Summary Card */}
        <Card style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryValue}>
                {formatMoney(monthlyTotal, 0)}
              </Text>
              <Text style={styles.summaryLabel}>Monthly cost</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryItem}>
              <Text style={[styles.summaryValue, { color: "#F59E0B" }]}>
                {dueSoon}
              </Text>
              <Text style={styles.summaryLabel}>Due soon</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryItem}>
              <Text style={[styles.summaryValue, { color: "#22C55E" }]}>
                {autoPayCount}
              </Text>
              <Text style={styles.summaryLabel}>Auto-pay</Text>
            </View>
          </View>
        </Card>

        {uncosted > 0 ? (
          <Text style={styles.billMeta}>
            Bills with an unknown schedule are not in the monthly cost:{" "}
            {uncosted}.
          </Text>
        ) : null}
        {error ? (
          <Text style={styles.billMeta} accessibilityRole="alert">
            We could not update your bills. These are the last ones we loaded.
          </Text>
        ) : null}

        {/* Calendar Strip */}
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Upcoming
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.calendarScroll}
        >
          {calendarDays.map((day, idx) => (
            <View
              key={idx}
              style={[styles.calendarDay, idx === 0 && styles.calendarDayToday]}
            >
              <Text
                style={[
                  styles.calendarWeekday,
                  idx === 0 && styles.calendarTextToday,
                ]}
              >
                {day.weekday}
              </Text>
              <Text
                style={[
                  styles.calendarDate,
                  idx === 0 && styles.calendarTextToday,
                ]}
              >
                {day.day}
              </Text>
              {day.hasBill && <View style={styles.calendarDot} />}
            </View>
          ))}
        </ScrollView>

        {/* Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
        >
          {FILTERS.map((filter) => (
            <TouchableOpacity
              key={filter}
              testID={`bills-filter-${filter}`}
              style={[
                styles.filterChip,
                selectedFilter === filter && styles.filterChipActive,
              ]}
              accessibilityRole="radio"
              accessibilityState={{ checked: selectedFilter === filter }}
              hitSlop={8}
              onPress={() => setSelectedFilter(filter)}
            >
              <Text
                style={[
                  styles.filterChipText,
                  selectedFilter === filter && styles.filterChipTextActive,
                ]}
              >
                {FILTER_LABELS[filter]}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Bills List */}
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {filteredBills.length} {filteredBills.length === 1 ? "bill" : "bills"}
        </Text>
        {filteredBills.length === 0 ? (
          <View style={styles.emptyCard} testID="financial-bills-empty">
            <Ionicons
              name="receipt-outline"
              size={40}
              color={theme.colors.textSecondary}
            />
            <Text style={styles.emptyTitle}>No bills to show</Text>
            <Text style={styles.emptyText}>
              {bills.length > 0
                ? "No bills match this filter."
                : "Recurring bills from your linked accounts appear here."}
            </Text>
            {bills.length === 0 ? (
              <TouchableOpacity
                accessibilityRole="button"
                hitSlop={12}
                onPress={() => router.push("/financial/accounts")}
              >
                <Text style={styles.emptyAction}>Link an account</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          filteredBills.map((bill) => (
            <Card key={bill.id} style={styles.billCard}>
              <View style={styles.billRow}>
                <View
                  style={[
                    styles.billIcon,
                    {
                      backgroundColor:
                        bill.status === "due_soon"
                          ? "#FEF3C7"
                          : bill.status === "overdue"
                            ? "#FEE2E2"
                            : "#F3F4F6",
                    },
                  ]}
                >
                  <Ionicons
                    name={bill.icon as keyof typeof Ionicons.glyphMap}
                    size={20}
                    color={getStatusColor(bill.status)}
                  />
                </View>
                <View style={styles.billInfo}>
                  <View style={styles.billNameRow}>
                    <Text style={styles.billName}>
                      {bill.merchant || "Unnamed bill"}
                    </Text>
                    {bill.autoPay && (
                      <View style={styles.autoPayBadge}>
                        <Ionicons name="sync" size={10} color="#3B82F6" />
                        <Text style={styles.autoPayText}>Auto</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.billMeta}>
                    {bill.category
                      ? `${formatCategory(bill.category)}, ${bill.dueLabel}`
                      : bill.dueLabel}
                  </Text>
                </View>
                <View style={styles.billAmountContainer}>
                  <Text style={styles.billAmount}>
                    {formatMoney(bill.amount)}
                  </Text>
                  <View
                    style={[
                      styles.statusBadge,
                      { backgroundColor: `${getStatusColor(bill.status)}15` },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        { color: getStatusColor(bill.status) },
                      ]}
                    >
                      {getStatusLabel(bill.status)}
                    </Text>
                  </View>
                </View>
              </View>
            </Card>
          ))
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scrollView: { flex: 1, padding: theme.spacing.lg },
  summaryCard: { marginBottom: theme.spacing.lg },
  summaryRow: { flexDirection: "row", alignItems: "center" },
  summaryItem: { flex: 1, alignItems: "center" },
  summaryDivider: {
    width: 1,
    height: 40,
    backgroundColor: theme.colors.border,
  },
  summaryValue: { fontSize: 24, fontWeight: "700", color: theme.colors.text },
  summaryLabel: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: theme.colors.text,
    marginBottom: theme.spacing.md,
  },
  calendarScroll: {
    marginBottom: theme.spacing.lg,
    marginHorizontal: -theme.spacing.lg,
    paddingHorizontal: theme.spacing.lg,
  },
  calendarDay: {
    width: 48,
    height: 64,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
  },
  calendarDayToday: { backgroundColor: theme.colors.primary },
  calendarWeekday: { fontSize: 10, color: theme.colors.textSecondary },
  calendarDate: {
    fontSize: 18,
    fontWeight: "600",
    color: theme.colors.text,
    marginTop: 2,
  },
  calendarTextToday: { color: "#fff" },
  calendarDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#EF4444",
    marginTop: 4,
  },
  filterScroll: { marginBottom: theme.spacing.md },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    marginRight: 8,
  },
  filterChipActive: { backgroundColor: theme.colors.primary },
  filterChipText: { fontSize: 13, color: theme.colors.textSecondary },
  filterChipTextActive: { color: "#fff" },
  billCard: { marginBottom: theme.spacing.sm },
  billRow: { flexDirection: "row", alignItems: "center" },
  billIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  billInfo: { flex: 1 },
  billNameRow: { flexDirection: "row", alignItems: "center" },
  billName: { fontSize: 14, fontWeight: "600", color: theme.colors.text },
  autoPayBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#DBEAFE",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    marginLeft: 8,
  },
  autoPayText: {
    fontSize: 9,
    color: "#3B82F6",
    fontWeight: "600",
    marginLeft: 2,
  },
  billMeta: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 2,
    textTransform: "capitalize",
  },
  billAmountContainer: { alignItems: "flex-end" },
  billAmount: { fontSize: 16, fontWeight: "600", color: theme.colors.text },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    marginTop: 4,
  },
  statusText: { fontSize: 10, fontWeight: "600" },
  emptyCard: { alignItems: "center", padding: theme.spacing.xl },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: theme.colors.text,
    marginTop: theme.spacing.md,
  },
  emptyAction: {
    marginTop: theme.spacing.md,
    fontWeight: "600",
    color: theme.colors.primaryDark,
  },
  emptyText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 4,
    textAlign: "center",
  },
});
