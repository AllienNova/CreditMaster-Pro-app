import type { MonitoringAlert } from "../../services/api/credit";

export const ALERT_SEVERITY_LABELS: Record<
  MonitoringAlert["severity"],
  string
> = {
  low: "Low importance",
  medium: "Medium importance",
  high: "High importance",
  critical: "Critical",
};

const SOURCE_LABELS: Record<
  NonNullable<MonitoringAlert["sourceType"]>,
  string
> = {
  score_increase: "Score went up",
  score_decrease: "Score went down",
  new_account: "New account",
  new_inquiry: "New inquiry",
  account_closed: "Account closed",
  payment_missed: "Missed payment",
  credit_limit_change: "Credit limit changed",
  address_change: "Address changed",
  fraud_alert: "Fraud alert",
  identity_theft: "Identity theft",
};

const TYPE_LABELS: Record<MonitoringAlert["type"], string> = {
  new_account: "New account",
  score_change: "Score changed",
  inquiry: "New inquiry",
  address_change: "Address changed",
  fraud_alert: "Fraud alert",
  derogatory: "Negative item",
};

/** The type the server stored; the broader group only when it is missing. */
export const alertTypeLabel = (alert: MonitoringAlert): string =>
  alert.sourceType ? SOURCE_LABELS[alert.sourceType] : TYPE_LABELS[alert.type];
