import type { Dispute, DisputeStatus } from "../../services/api/types";

/** What each status means for the person, in words. Fynvita mails nothing. */
export const DISPUTE_STATUS_LABELS: Record<DisputeStatus, string> = {
  draft: "Draft, not mailed",
  ready: "Ready to mail",
  pending: "Open",
  in_progress: "Open",
  sent: "Marked as mailed",
  under_review: "Under review",
  resolved: "Resolved",
  rejected: "Rejected",
  deleted: "Deleted",
};

export const DISPUTE_OUTCOME_LABELS: Record<
  NonNullable<Dispute["outcome"]>,
  string
> = {
  removed: "Removed from your report",
  updated: "Corrected on your report",
  verified: "The bureau says it is accurate",
  pending: "No outcome yet",
};

/** "late_payment" as "Late payment"; empty stays empty. */
export function readableType(type: string): string {
  const words = type.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
