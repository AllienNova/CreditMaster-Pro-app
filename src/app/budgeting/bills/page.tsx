"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Plus,
  Clock,
  AlertTriangle,
  CheckCircle,
  DollarSign,
  CreditCard,
  Zap,
  Home,
  Wifi,
  Smartphone,
  Car,
  Shield,
  X,
} from "lucide-react";
import Link from "next/link";
import { AddBillForm } from "./AddBillForm";
import { toCalendarDate } from "@/components/financial/calendarDate";
import { createClient } from "@/lib/supabase/client";
import type { Bill as ApiBill } from "@/lib/financial/types/bill.types";

interface Bill {
  id: string;
  name: string;
  payee: string;
  amount: number;
  category: string;
  dueDay: number;
  nextDueDate: Date;
  autopayEnabled: boolean;
  status: "pending" | "overdue";
  icon: React.ReactNode;
}

interface CalendarDay {
  date: Date;
  bills: Bill[];
  isCurrentMonth: boolean;
  isToday: boolean;
}

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  housing: <Home className="w-4 h-4" />,
  utilities: <Zap className="w-4 h-4" />,
  internet: <Wifi className="w-4 h-4" />,
  phone: <Smartphone className="w-4 h-4" />,
  insurance: <Shield className="w-4 h-4" />,
  auto: <Car className="w-4 h-4" />,
  credit_card: <CreditCard className="w-4 h-4" />,
};

/**
 * Map an API bill (GET /api/financial/bills → `{ bills }`) to the shape this
 * page renders. Field names verified against
 * `src/lib/financial/types/bill.types.ts`:
 * - `name`/`payee` ← `merchantName` (the API models a single merchant, not a
 *   separate biller name and payee).
 * - `nextDueDate` ← the calendar day of `api.nextDueDate` (an ISO string over
 *   JSON); `dueDay` ← that date's day-of-month.
 * - `autopayEnabled` ← `isAutoPay`.
 * - `icon` ← `CATEGORY_ICONS[category]`, with a generic money icon fallback
 *   for API categories that have no dedicated icon (rent, mortgage,
 *   subscription, loan, streaming, other).
 * - `status`: the API `status` field is lifecycle (`active`/`paused`/
 *   `cancelled`), NOT payment status, so it cannot supply pending/overdue.
 *   Payment status is derived from the due date vs. today. Bills are fetched
 *   with `activeOnly=true`, so only lifecycle-active bills reach this map.
 */
function mapApiBillToBill(api: ApiBill): Bill {
  const nextDueDate = toCalendarDate(String(api.nextDueDate));
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const status: Bill["status"] =
    nextDueDate.getTime() < startOfToday.getTime() ? "overdue" : "pending";

  return {
    id: api.id,
    name: api.merchantName,
    payee: api.merchantName,
    amount: api.amount,
    category: api.category,
    dueDay: nextDueDate.getDate(),
    nextDueDate,
    autopayEnabled: api.isAutoPay,
    status,
    icon: CATEGORY_ICONS[api.category] ?? <DollarSign className="w-4 h-4" />,
  };
}

export default function BillCalendarPage() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAddBillModal, setShowAddBillModal] = useState(false);
  const [view, setView] = useState<"calendar" | "list">("calendar");

  const loadBills = useCallback(async () => {
    setLoading(true);
    setError(null);

    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      setBills([]);
      setError("Sign in to view your bills.");
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/financial/bills?activeOnly=true", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!res.ok) {
        throw new Error(`Failed to load bills (${res.status})`);
      }
      const data = (await res.json()) as { bills?: ApiBill[] };
      setBills((data.bills ?? []).map(mapApiBillToBill));
    } catch (err) {
      setBills([]);
      setError(err instanceof Error ? err.message : "Failed to load bills.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBills();
  }, [loadBills]);

  const getDaysInMonth = (date: Date): CalendarDay[] => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const days: CalendarDay[] = [];

    // Add days from previous month
    const firstDayOfWeek = firstDay.getDay();
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = new Date(year, month, -i);
      days.push({
        date: d,
        bills: getBillsForDate(d),
        isCurrentMonth: false,
        isToday: d.getTime() === today.getTime(),
      });
    }

    // Add days of current month
    for (let i = 1; i <= lastDay.getDate(); i++) {
      const d = new Date(year, month, i);
      days.push({
        date: d,
        bills: getBillsForDate(d),
        isCurrentMonth: true,
        isToday: d.getTime() === today.getTime(),
      });
    }

    // Add days from next month
    const remainingDays = 42 - days.length;
    for (let i = 1; i <= remainingDays; i++) {
      const d = new Date(year, month + 1, i);
      days.push({
        date: d,
        bills: getBillsForDate(d),
        isCurrentMonth: false,
        isToday: d.getTime() === today.getTime(),
      });
    }

    return days;
  };

  const getBillsForDate = (date: Date): Bill[] => {
    return bills.filter((bill) => {
      const billDate = new Date(bill.nextDueDate);
      return (
        billDate.getDate() === date.getDate() &&
        billDate.getMonth() === date.getMonth() &&
        billDate.getFullYear() === date.getFullYear()
      );
    });
  };

  const navigateMonth = (direction: "prev" | "next") => {
    setCurrentDate((prev) => {
      const newDate = new Date(prev);
      if (direction === "prev") {
        newDate.setMonth(newDate.getMonth() - 1);
      } else {
        newDate.setMonth(newDate.getMonth() + 1);
      }
      return newDate;
    });
  };

  const getMonthStats = () => {
    const monthBills = bills.filter((bill) => {
      const billDate = new Date(bill.nextDueDate);
      return (
        billDate.getMonth() === currentDate.getMonth() &&
        billDate.getFullYear() === currentDate.getFullYear()
      );
    });

    return {
      totalDue: monthBills.reduce((sum, b) => sum + b.amount, 0),
      billCount: monthBills.length,
      overdue: monthBills.filter((b) => b.status === "overdue").length,
      autopay: monthBills.filter((b) => b.autopayEnabled).length,
    };
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600 mx-auto mb-4" />
          <p role="status" className="text-gray-600 dark:text-slate-400">
            Loading your bills...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-8 max-w-md w-full text-center">
          <div className="p-3 bg-red-100 dark:bg-red-900/30 rounded-full w-fit mx-auto mb-4">
            <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-400" />
          </div>
          <h1 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
            Couldn&apos;t load your bills
          </h1>
          <p role="alert" className="text-gray-600 dark:text-slate-400 mb-6">
            {error}
          </p>
          <button
            onClick={loadBills}
            className="px-4 py-2 bg-emerald-600 text-white rounded-lg font-medium hover:bg-emerald-700 transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const stats = getMonthStats();
  const calendarDays = getDaysInMonth(currentDate);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount);
  };

  const upcomingBills = bills
    .filter((b) => b.status === "pending")
    .sort((a, b) => a.nextDueDate.getTime() - b.nextDueDate.getTime())
    .slice(0, 5);

  const overdueBills = bills.filter((b) => b.status === "overdue");

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-8">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-green-100 dark:bg-green-900 rounded-lg">
                <Calendar className="w-6 h-6 text-green-600 dark:text-green-400" />
              </div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
                Bill Calendar
              </h1>
            </div>
            <p className="text-gray-600 dark:text-slate-400">
              Track and manage your recurring bills
            </p>
          </div>

          <div className="flex items-center gap-3 mt-4 sm:mt-0">
            <div className="flex bg-gray-100 dark:bg-slate-800 rounded-lg p-1">
              <button
                onClick={() => setView("calendar")}
                aria-pressed={view === "calendar"}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${view === "calendar" ? "bg-white dark:bg-slate-700 text-gray-900 dark:text-white shadow-sm" : "text-gray-600 dark:text-slate-400"}`}
              >
                Calendar
              </button>
              <button
                onClick={() => setView("list")}
                aria-pressed={view === "list"}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${view === "list" ? "bg-white dark:bg-slate-700 text-gray-900 dark:text-white shadow-sm" : "text-gray-600 dark:text-slate-400"}`}
              >
                List
              </button>
            </div>
            <button
              onClick={() => setShowAddBillModal(true)}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg font-medium hover:bg-emerald-700 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add Bill
            </button>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-100 dark:bg-blue-900 rounded-lg">
                <DollarSign className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  Total Due
                </p>
                <p className="text-xl font-bold text-gray-900 dark:text-white">
                  {formatCurrency(stats.totalDue)}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-100 dark:bg-blue-900 rounded-lg">
                <Calendar className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  Bills This Month
                </p>
                <p className="text-xl font-bold text-gray-900 dark:text-white">
                  {stats.billCount}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div
                className={`p-2 rounded-lg ${stats.overdue > 0 ? "bg-red-100" : "bg-green-100 dark:bg-green-900"}`}
              >
                {stats.overdue > 0 ? (
                  <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400" />
                ) : (
                  <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400" />
                )}
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  Overdue
                </p>
                <p
                  className={`text-xl font-bold ${
                    stats.overdue > 0 ? "text-red-600" : "text-green-600"
                  }`}
                >
                  {stats.overdue}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-emerald-100 dark:bg-emerald-900 rounded-lg">
                <Zap className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  On Autopay
                </p>
                <p className="text-xl font-bold text-gray-900 dark:text-white">
                  {stats.autopay}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Calendar / List View */}
          <div className="lg:col-span-2">
            {bills.length === 0 ? (
              <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-12 text-center">
                <div className="p-3 bg-green-100 dark:bg-green-900/30 rounded-full w-fit mx-auto mb-4">
                  <Calendar className="w-6 h-6 text-green-600 dark:text-green-400" />
                </div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                  No bills yet
                </h2>
                <p className="text-gray-600 dark:text-slate-400 mb-6">
                  Add your recurring bills to see their due dates here.
                </p>
                <button
                  onClick={() => setShowAddBillModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg font-medium hover:bg-emerald-700 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Add Bill
                </button>
              </div>
            ) : view === "calendar" ? (
              <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-6">
                {/* Calendar Header */}
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
                    {currentDate.toLocaleDateString("en-US", {
                      month: "long",
                      year: "numeric",
                    })}
                  </h2>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => navigateMonth("prev")}
                      className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                      aria-label="Previous month"
                    >
                      <ChevronLeft className="w-5 h-5 text-gray-600 dark:text-slate-400" />
                    </button>
                    <button
                      onClick={() => setCurrentDate(new Date())}
                      className="px-3 py-1 text-sm font-medium text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 rounded-lg transition-colors"
                    >
                      Today
                    </button>
                    <button
                      onClick={() => navigateMonth("next")}
                      className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                      aria-label="Next month"
                    >
                      <ChevronRight className="w-5 h-5 text-gray-600 dark:text-slate-400" />
                    </button>
                  </div>
                </div>

                {/* Calendar Grid */}
                <div className="grid grid-cols-7 gap-1">
                  {/* Day Headers */}
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                    (day) => (
                      <div
                        key={day}
                        className="text-center text-sm font-medium text-gray-500 dark:text-slate-400 py-2"
                      >
                        {day}
                      </div>
                    ),
                  )}

                  {/* Calendar Days */}
                  {calendarDays.map((day, index) => (
                    <button
                      key={index}
                      onClick={() => setSelectedDate(day.date)}
                      className={`min-h-[80px] p-2 rounded-lg border transition-all ${day.isToday ? "border-green-500 bg-green-50" : day.isCurrentMonth ? "border-gray-200 hover:border-gray-300 dark:border-slate-600 dark:hover:border-gray-600" : "border-transparent bg-gray-50 dark:bg-slate-800/50"} ${selectedDate?.getTime() === day.date.getTime() ? "ring-2 ring-green-500" : ""}`}
                    >
                      <div
                        className={`text-sm font-medium ${day.isCurrentMonth ? "text-gray-900" : "text-gray-400 dark:text-slate-600"}`}
                      >
                        {day.date.getDate()}
                      </div>

                      {day.bills.length > 0 && (
                        <div className="mt-1 space-y-1">
                          {day.bills.slice(0, 2).map((bill) => (
                            <div
                              key={bill.id}
                              className={`text-xs px-1 py-0.5 rounded truncate ${bill.status === "overdue" ? "bg-red-100 text-red-700" : "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300"}`}
                            >
                              {bill.name}
                            </div>
                          ))}
                          {day.bills.length > 2 && (
                            <div className="text-xs text-gray-500 dark:text-slate-400">
                              +{day.bills.length - 2} more
                            </div>
                          )}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* List View */
              <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-6">
                <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
                  All Bills
                </h2>
                <div className="space-y-3">
                  {bills.map((bill) => (
                    <div
                      key={bill.id}
                      className="flex items-center justify-between p-4 bg-gray-50 dark:bg-slate-700/50 rounded-lg"
                    >
                      <div className="flex items-center gap-4">
                        <div
                          className={`p-2 rounded-lg ${bill.status === "overdue" ? "bg-red-100 text-red-600" : "bg-gray-100 dark:bg-slate-600 text-gray-600 dark:text-slate-300"}`}
                        >
                          {bill.icon}
                        </div>
                        <div>
                          <h3 className="font-medium text-gray-900 dark:text-white">
                            {bill.name}
                          </h3>
                          <p className="text-sm text-gray-500 dark:text-slate-400">
                            Due{" "}
                            {bill.nextDueDate.toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-gray-900 dark:text-white">
                          {formatCurrency(bill.amount)}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          {bill.autopayEnabled && (
                            <span className="text-xs px-2 py-0.5 bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300 rounded">
                              Autopay
                            </span>
                          )}
                          {bill.status === "overdue" && (
                            <span className="text-xs px-2 py-0.5 bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300 rounded">
                              Overdue
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Overdue Alert */}
            {overdueBills.length > 0 && (
              <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4">
                <div className="flex items-center gap-2 mb-3">
                  <AlertTriangle className="w-5 h-5 text-red-600" />
                  <h2 className="font-semibold text-red-800 dark:text-red-200">
                    Overdue Bills
                  </h2>
                </div>
                <div className="space-y-2">
                  {overdueBills.map((bill) => (
                    <div
                      key={bill.id}
                      className="flex items-center justify-between"
                    >
                      <span className="text-red-700 dark:text-red-300">
                        {bill.name}
                      </span>
                      <span className="font-semibold text-red-800 dark:text-red-200">
                        {formatCurrency(bill.amount)}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-sm text-red-700 dark:text-red-300">
                  These due dates have passed. Pay each biller directly. If you
                  already paid, update the due date.
                </p>
                <Link
                  href="/financial/bills"
                  className="mt-2 inline-block text-sm font-medium text-red-800 underline dark:text-red-200"
                >
                  Manage bills
                </Link>
              </div>
            )}

            {/* Upcoming Bills */}
            <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-4">
              <div className="flex items-center gap-2 mb-4">
                <Clock className="w-5 h-5 text-gray-500 dark:text-slate-400" />
                <h2 className="font-semibold text-gray-900 dark:text-white">
                  Upcoming Bills
                </h2>
              </div>
              <div className="space-y-3">
                {upcomingBills.length === 0 && (
                  <p className="text-sm text-gray-500 dark:text-slate-400">
                    Nothing coming up.
                  </p>
                )}
                {upcomingBills.map((bill) => {
                  const daysUntil = Math.ceil(
                    (bill.nextDueDate.getTime() - Date.now()) /
                      (1000 * 60 * 60 * 24),
                  );
                  return (
                    <div
                      key={bill.id}
                      className="flex items-center justify-between py-2 border-b border-gray-100 dark:border-slate-700 last:border-0"
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-1.5 bg-gray-100 dark:bg-slate-700 rounded">
                          {bill.icon}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-900 dark:text-white">
                            {bill.name}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-slate-400">
                            {daysUntil <= 0
                              ? "Due today"
                              : `Due in ${daysUntil} ${daysUntil === 1 ? "day" : "days"}`}
                          </p>
                        </div>
                      </div>
                      <span className="font-semibold text-gray-900 dark:text-white">
                        {formatCurrency(bill.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Reminders */}
            <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm p-4">
              <h2 className="font-semibold text-gray-900 dark:text-white mb-2">
                Bill reminders
              </h2>
              <p className="text-sm text-gray-600 dark:text-slate-400 mb-3">
                Choose which reminders you receive in your settings.
              </p>
              <Link
                href="/financial/settings"
                className="text-sm font-medium text-emerald-700 underline dark:text-emerald-400"
              >
                Manage reminders
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Add Bill Modal */}
      <AnimatePresence>
        {showAddBillModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
            onClick={() => setShowAddBillModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="add-bill-title"
              className="bg-white dark:bg-slate-800 rounded-xl shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <h2
                  id="add-bill-title"
                  className="text-xl font-semibold text-gray-900 dark:text-white"
                >
                  Add New Bill
                </h2>
                <button
                  onClick={() => setShowAddBillModal(false)}
                  className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg"
                  aria-label="Close modal"
                >
                  <X className="w-5 h-5 text-gray-500 dark:text-slate-400" />
                </button>
              </div>

              <AddBillForm
                onCancel={() => setShowAddBillModal(false)}
                onAdded={() => {
                  setShowAddBillModal(false);
                  void loadBills();
                }}
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
