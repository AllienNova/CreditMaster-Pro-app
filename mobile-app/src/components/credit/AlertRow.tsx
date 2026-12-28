import React from "react";
import { router } from "expo-router";
import type { MonitoringAlert } from "../../services/api/credit";
import { ALERT_SEVERITY_LABELS, alertTypeLabel } from "./alertLabels";
import { bureauName, formatDate, LinkRow } from "./ScreenKit";

export function AlertRow({ alert }: { alert: MonitoringAlert }) {
  const detail = [
    alertTypeLabel(alert),
    alert.bureau ? bureauName(alert.bureau) : null,
    formatDate(alert.createdAt) || null,
    ALERT_SEVERITY_LABELS[alert.severity],
  ]
    .filter(Boolean)
    .join(". ");
  const status = alert.acknowledged ? "Read" : "New";
  return (
    <LinkRow
      title={alert.title}
      detail={detail}
      meta={status}
      accessibilityLabel={`${status}. ${alert.title}. ${detail}`}
      onPress={() => router.push(`/monitoring/alerts/${alert.id}`)}
    />
  );
}
