/**
 * Adapts `/api/credit-monitoring/alerts` into the shape the credit-freeze
 * screen renders.
 *
 * The screen used to fetch `/api/credit-builder/identity-alerts`, which nobody
 * ever implemented, and read `data.alerts` from the 404. Re-pointing it at the
 * endpoint that does exist is not enough on its own: five of seven fields
 * disagree, and the endpoint answers `{ success, data }` rather than
 * `{ alerts }`. Swapping a 404 for a silently empty list would be worse than
 * the 404, because the screen would look correct and show nothing.
 *
 * Mapping decisions worth stating, because each one is a judgement rather than
 * a rename:
 *
 * - **`resolved` comes from `read`.** There is no `resolved` column on
 *   `credit_alerts`. "The user has seen it" is the only signal that exists, so
 *   it is what the flag means here. It is not a claim that anything was fixed.
 * - **`critical` collapses to `high`.** The screen's severity union has three
 *   values and the server's has four. Dropping critical alerts entirely, or
 *   showing them as `low`, are both worse than showing them at the screen's
 *   ceiling.
 * - **`fraud_alert` and `identity_theft` both become `suspicious_activity`.**
 *   The screen's category union is coarser than the server's.
 */

import { z } from "zod";
import type { AlertType } from "./credit-monitoring-service";

/** The categories this screen displays; anything else is not requested. */
export const IDENTITY_ALERT_TYPES = [
  "fraud_alert",
  "identity_theft",
  "new_account",
  "new_inquiry",
  "address_change",
] as const satisfies readonly AlertType[];

const serverAlertSchema = z.object({
  id: z.string(),
  type: z.string(),
  bureau: z.string().nullish(),
  title: z.string().nullish(),
  message: z.string().nullish(),
  severity: z.enum(["low", "medium", "high", "critical"]).catch("medium"),
  read: z.boolean().catch(false),
  createdAt: z.union([z.string(), z.date()]).nullish(),
});

const responseSchema = z.object({
  success: z.boolean().optional(),
  data: z.array(serverAlertSchema).nullish(),
});

export type IdentityAlertView = {
  id: string;
  type: "hard_inquiry" | "new_account" | "address_change" | "suspicious_activity";
  bureau: string;
  description: string;
  timestamp: Date;
  severity: "low" | "medium" | "high";
  resolved: boolean;
};

/**
 * What the screen needs to tell apart. An empty list because the user is on a
 * tier without credit monitoring is not the same as an empty list because they
 * have no alerts, and rendering both as "all clear" is a false reassurance
 * about identity theft.
 */
export type IdentityAlertsResult =
  | { status: "ok"; alerts: IdentityAlertView[] }
  | { status: "not-entitled" }
  | { status: "failed"; reason: string };

const TYPE_MAP: Record<string, IdentityAlertView["type"]> = {
  fraud_alert: "suspicious_activity",
  identity_theft: "suspicious_activity",
  new_inquiry: "hard_inquiry",
  new_account: "new_account",
  address_change: "address_change",
};

function toSeverity(value: string): IdentityAlertView["severity"] {
  return value === "critical" ? "high" : (value as IdentityAlertView["severity"]);
}

export function toIdentityAlertViews(payload: unknown): IdentityAlertView[] {
  const parsed = responseSchema.safeParse(payload);
  if (!parsed.success) return [];

  return (parsed.data.data ?? []).flatMap((alert) => {
    const type = TYPE_MAP[alert.type];
    // A category the screen has no way to render is dropped rather than
    // forced into the nearest bucket, which would misdescribe it.
    if (!type) return [];
    const created = alert.createdAt ? new Date(alert.createdAt) : null;
    return [
      {
        id: alert.id,
        type,
        bureau: alert.bureau ?? "all bureaus",
        description: alert.message || alert.title || "Alert",
        timestamp: created && !Number.isNaN(created.getTime()) ? created : new Date(0),
        severity: toSeverity(alert.severity),
        resolved: alert.read,
      },
    ];
  });
}

/**
 * Fetches and adapts in one place, so no caller has to remember that a 403
 * means "wrong tier" rather than "no alerts".
 */
export async function fetchIdentityAlerts(
  fetchImpl: typeof fetch = fetch,
): Promise<IdentityAlertsResult> {
  const query = IDENTITY_ALERT_TYPES.join(",");
  let response: Response;
  try {
    response = await fetchImpl(
      `/api/credit-monitoring/alerts?type=${encodeURIComponent(query)}&limit=50`,
    );
  } catch (error) {
    return { status: "failed", reason: (error as Error).message };
  }

  if (response.status === 403) return { status: "not-entitled" };
  if (!response.ok) {
    return { status: "failed", reason: `HTTP ${response.status}` };
  }

  try {
    return { status: "ok", alerts: toIdentityAlertViews(await response.json()) };
  } catch (error) {
    return { status: "failed", reason: (error as Error).message };
  }
}
