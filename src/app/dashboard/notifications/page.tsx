import NotificationCenter from "@/components/notifications/NotificationCenter";
import Link from "next/link";

export default function NotificationsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <Link
          href="/dashboard"
          className="text-sm text-blue-600 hover:underline"
        >
          Back to dashboard
        </Link>
        <h1 className="mt-2 text-3xl font-bold text-gray-900 dark:text-white">
          Notifications
        </h1>
        <p className="mt-2 text-gray-600 dark:text-slate-300">
          Review updates and manage your notifications.
        </p>
      </div>
      <NotificationCenter />
    </div>
  );
}
