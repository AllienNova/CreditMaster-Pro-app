/** The reader's credit alerts, with a way to mark them read. */

"use client";

import { useState } from "react";
import type { CreditAlert } from "@/lib/credit-monitoring/credit-monitoring-service";
import {
  BODY_CLASS,
  SECONDARY_BUTTON_CLASS,
  SUBHEADING_CLASS,
} from "@/components/credit/ScreenParts";

interface CreditAlertsListProps {
  alerts: CreditAlert[];
  onRefresh: () => void;
}

const MARK_ALL = "all";

async function markRead(target: string): Promise<void> {
  const response = await fetch("/api/credit-monitoring/alerts", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      target === MARK_ALL ? { markAllAsRead: true } : { alertId: target },
    ),
  });
  if (!response.ok) throw new Error(`Status ${response.status}`);
}

export default function CreditAlertsList({
  alerts,
  onRefresh,
}: CreditAlertsListProps) {
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const mark = async (target: string) => {
    setPending(target);
    setFailed(false);
    try {
      await markRead(target);
      onRefresh();
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  };

  if (alerts.length === 0) {
    return <p className={BODY_CLASS}>You have no credit alerts.</p>;
  }

  return (
    <div>
      {failed && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          We could not update your alerts. Try again.
        </p>
      )}
      {alerts.some((alert) => !alert.read) && (
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => mark(MARK_ALL)}
          className={`mb-3 ${SECONDARY_BUTTON_CLASS}`}
        >
          Mark all as read
        </button>
      )}
      <ul className="divide-y divide-gray-200 dark:divide-slate-700">
        {alerts.map((alert) => (
          <li
            key={alert.id}
            className="flex flex-wrap items-start justify-between gap-4 py-4"
          >
            <div>
              <h3 className={SUBHEADING_CLASS}>
                {alert.title}
                {!alert.read && (
                  <span className="ml-2 text-sm font-medium text-emerald-700">
                    New
                  </span>
                )}
              </h3>
              <p className={BODY_CLASS}>{alert.message}</p>
              <p className={`capitalize ${BODY_CLASS}`}>
                {[
                  new Date(alert.createdAt).toLocaleDateString(),
                  alert.bureau,
                  `${alert.severity} priority`,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
            {!alert.read && (
              <button
                type="button"
                disabled={pending !== null}
                onClick={() => mark(alert.id)}
                aria-label={`Mark "${alert.title}" as read`}
                className={SECONDARY_BUTTON_CLASS}
              >
                Mark read
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
