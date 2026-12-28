"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Notification,
  NotificationType,
} from "@/lib/notifications/notification-service";
import NotificationItem from "./NotificationItem";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAuth } from "@/hooks/useAuth";

type FilterType = "all" | "unread" | NotificationType;

export default function NotificationCenter() {
  const { user, loading: authLoading } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterType>("all");

  const [mutationError, setMutationError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const mutationInFlight = useRef(false);
  const requestVersion = useRef(0);
  const ownerId = user?.id;

  const fetchNotifications = useCallback(async (): Promise<boolean> => {
    if (!ownerId) return false;
    const version = ++requestVersion.current;
    try {
      const response = await fetch("/api/notifications");
      if (!response.ok) throw new Error("Failed to load notifications");
      const data = await response.json();
      if (version !== requestVersion.current) return false;
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
      setError(null);
      return true;
    } catch (err) {
      if (version === requestVersion.current) {
        setError(
          err instanceof Error ? err.message : "Failed to load notifications",
        );
      }
      return false;
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    setNotifications([]);
    setUnreadCount(0);
    setError(null);
    setMutationError(null);
    setLoading(true);
    if (!authLoading && ownerId) {
      void fetchNotifications();
      const interval = setInterval(() => {
        if (!mutationInFlight.current) void fetchNotifications();
      }, 30000);
      return () => {
        clearInterval(interval);
        requestVersion.current++;
      };
    }
    if (!authLoading) setLoading(false);
    return () => {
      requestVersion.current++;
    };
  }, [authLoading, ownerId, fetchNotifications]);

  const mutateNotification = async (
    url: string,
    options: RequestInit,
    failureMessage: string,
  ): Promise<boolean> => {
    if (!ownerId || mutationInFlight.current) return false;
    mutationInFlight.current = true;
    setPending(true);
    setMutationError(null);
    const version = ++requestVersion.current;
    try {
      const response = await fetch(url, options);
      if (!response.ok) throw new Error(failureMessage);
      if (version !== requestVersion.current) return false;
      // The count covers all notifications, including rows outside this page.
      return await fetchNotifications();
    } catch (err) {
      if (version === requestVersion.current) {
        setMutationError(err instanceof Error ? err.message : failureMessage);
      }
      return false;
    } finally {
      mutationInFlight.current = false;
      setPending(false);
    }
  };

  const handleMarkAsRead = (notificationId: string) =>
    mutateNotification(
      "/api/notifications",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId, action: "mark_read" }),
      },
      "Failed to mark notification as read. Please try again.",
    );

  const handleMarkAllAsRead = () =>
    mutateNotification(
      "/api/notifications",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      },
      "Failed to mark all notifications as read. Please try again.",
    );

  const handleDelete = (notificationId: string) =>
    mutateNotification(
      `/api/notifications?notificationId=${encodeURIComponent(notificationId)}`,
      {
        method: "DELETE",
      },
      "Failed to delete notification. Please try again.",
    );

  const filteredNotifications = notifications.filter((notification) => {
    if (filter === "unread") return !notification.read;
    return filter === "all" || notification.type === filter;
  });

  const filterOptions: { value: FilterType; label: string }[] = [
    { value: "all", label: "All Notifications" },
    { value: "unread", label: "Unread" },
    { value: "dispute_update", label: "Disputes" },
    { value: "score_reminder", label: "Credit Score" },
    { value: "payment_success", label: "Payments" },
    { value: "document_uploaded", label: "Documents" },
  ];

  if (authLoading || loading) {
    return (
      <div
        role="status"
        aria-label="Loading notifications"
        className="bg-white dark:bg-slate-800 rounded-lg shadow animate-pulse"
      >
        <div className="p-6 border-b border-gray-200 dark:border-slate-700">
          <div className="h-10 bg-gray-200 dark:bg-slate-700 rounded w-1/3"></div>
        </div>
        <div className="divide-y divide-gray-200 dark:divide-slate-700">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="p-6">
              <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-3/4 mb-2"></div>
              <div className="h-3 bg-gray-200 dark:bg-slate-700 rounded w-1/2"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!user) return <p role="status">Sign in to view your notifications.</p>;

  if (error) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
        <div className="text-center py-12">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
            We could not load your notifications
          </h2>
          <p role="alert" className="text-gray-600 dark:text-slate-300 mb-4">
            {error}
          </p>
          <button
            type="button"
            onClick={fetchNotifications}
            className="px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg shadow">
      {mutationError && (
        <p role="alert" className="p-4 text-red-700 dark:text-red-300">
          {mutationError}
        </p>
      )}
      {/* Header */}
      <div className="p-6 border-b border-gray-200 dark:border-slate-700">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          {/* Filter */}
          <div className="flex items-center gap-3">
            <select
              aria-label="Filter notifications"
              value={filter}
              onChange={(e) => setFilter(e.target.value as FilterType)}
              className="px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              {filterOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            {unreadCount > 0 && (
              <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm font-semibold">
                {unreadCount} unread
              </span>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  void handleMarkAllAsRead();
                }}
                className="px-4 py-2 text-sm text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
              >
                Mark all as read
              </button>
            )}
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                void fetchNotifications();
              }}
              className="px-4 py-2 text-sm border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 dark:bg-slate-900 transition-colors"
              title="Refresh"
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Notifications List */}
      <div>
        {filteredNotifications.length === 0 ? (
          <EmptyState
            type="no-alerts"
            title={
              filter === "unread"
                ? "No unread notifications"
                : "No notifications yet"
            }
            description={
              filter === "unread"
                ? "You have read everything."
                : "Messages about your account appear here."
            }
          />
        ) : (
          <div className="divide-y divide-gray-200 dark:divide-slate-700">
            {filteredNotifications.map((notification) => (
              <NotificationItem
                key={notification.id}
                notification={notification}
                onMarkAsRead={handleMarkAsRead}
                onDelete={handleDelete}
                disabled={pending}
              />
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      {filteredNotifications.length > 0 && (
        <div className="p-4 bg-gray-50 dark:bg-slate-900 border-t border-gray-200 dark:border-slate-700 text-center text-sm text-gray-600 dark:text-slate-300">
          Showing {filteredNotifications.length} of {notifications.length}{" "}
          notifications
        </div>
      )}
    </div>
  );
}
