"use client";

import {
  Notification,
  NotificationType,
} from "@/lib/notifications/notification-service";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";

interface NotificationItemProps {
  notification: Notification;
  onMarkAsRead: (notificationId: string) => Promise<boolean>;
  onDelete: (notificationId: string) => Promise<boolean>;
  disabled?: boolean;
}

export default function NotificationItem({
  notification,
  onMarkAsRead,
  onDelete,
  disabled = false,
}: NotificationItemProps) {
  const router = useRouter();

  const getNotificationColor = (type: NotificationType): string => {
    switch (type) {
      case "dispute_update":
      case "dispute_reminder":
      case "draft_reminder":
        return "bg-blue-50 text-blue-700 border-blue-200";
      case "dispute_overdue":
        return "bg-red-50 text-red-700 border-red-200";
      case "score_reminder":
        return "bg-blue-50 text-blue-700 border-blue-200";
      case "payment_success":
        return "bg-green-50 text-green-700 border-green-200";
      case "subscription_expiring":
        return "bg-yellow-50 text-yellow-700 border-yellow-200";
      case "document_uploaded":
        return "bg-orange-50 text-orange-700 border-orange-200";
      case "welcome":
        return "bg-blue-50 text-blue-700 border-blue-200";
      case "tip":
      case "system":
        return "bg-gray-50 dark:bg-slate-900 text-gray-700 dark:text-slate-200 border-gray-200 dark:border-slate-700";
      default:
        return "bg-gray-50 dark:bg-slate-900 text-gray-700 dark:text-slate-200 border-gray-200 dark:border-slate-700";
    }
  };

  const formatDate = (date: Date): string => {
    const now = new Date();
    const notifDate = new Date(date);
    if (!Number.isFinite(notifDate.getTime())) return "Date unavailable";
    const diffMs = Math.max(0, now.getTime() - notifDate.getTime());
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;

    return notifDate.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year:
        notifDate.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
    });
  };

  const handleClick = async () => {
    if (disabled) return;
    if (!notification.read && !(await onMarkAsRead(notification.id))) return;
    if (typeof notification.data?.disputeId === "string") {
      router.push(
        `/disputes/${encodeURIComponent(notification.data.disputeId)}`,
      );
    } else if (typeof notification.data?.documentId === "string") {
      router.push(
        `/documents/${encodeURIComponent(notification.data.documentId)}`,
      );
    } else if (
      notification.type.startsWith("payment_") ||
      notification.type.startsWith("subscription_")
    ) {
      router.push("/billing");
    }
  };

  return (
    <div
      className={`p-6 hover:bg-gray-50 dark:hover:bg-slate-700 dark:bg-slate-900 transition-colors ${
        !notification.read ? "bg-blue-50/30" : ""
      }`}
    >
      <div className="flex items-start gap-4">
        {/* Icon */}
        <div
          className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl flex-shrink-0 border ${getNotificationColor(
            notification.type,
          )}`}
        >
          <Bell className="h-6 w-6" aria-hidden="true" />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-4">
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                void handleClick();
              }}
              className="flex-1 text-left rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <span
                className={`block text-sm font-semibold mb-1 ${!notification.read ? "text-gray-900 dark:text-slate-100" : "text-gray-700 dark:text-slate-200"}`}
              >
                {notification.title}
                {!notification.read && (
                  <>
                    <span
                      aria-hidden="true"
                      className="ml-2 inline-block h-2 w-2 rounded-full bg-emerald-600"
                    />
                    <span className="sr-only"> (unread)</span>
                  </>
                )}
              </span>
              <span className="block text-sm text-gray-600 dark:text-slate-300 mb-2">
                {notification.message}
              </span>
              <span className="flex items-center gap-3 text-xs text-gray-500 dark:text-slate-400">
                <span>{formatDate(notification.createdAt)}</span>
                {notification.data &&
                  Object.keys(notification.data).length > 0 && (
                    <span className="px-2 py-1 bg-gray-100 dark:bg-slate-800 rounded">
                      {notification.type.replace(/_/g, " ")}
                    </span>
                  )}
              </span>
            </button>

            {/* Actions */}
            <div className="flex items-center gap-2">
              {!notification.read && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    void onMarkAsRead(notification.id);
                  }}
                  className="px-3 py-1 text-xs text-blue-600 hover:bg-blue-50 rounded transition-colors"
                  aria-label="Mark as read"
                >
                  Mark read
                </button>
              )}
              <button
                type="button"
                disabled={disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  void onDelete(notification.id);
                }}
                className="px-3 py-1 text-xs text-red-600 hover:bg-red-50 rounded transition-colors"
                aria-label="Delete"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
