export type FlagKey =
  | "auth.deny_by_default"
  | "webhooks.enabled"
  | "payouts.enabled"
  // Fail-closed gates (read with isFlagEnabledFailClosed): any read error means off.
  | "gemini_tools"
  | "gemini_evidence_vault"
  | "tax_doc_extraction"
  | "trading_live_orders"
  | "credit_bureau_submit"
  | "credit_bureau_pull";
