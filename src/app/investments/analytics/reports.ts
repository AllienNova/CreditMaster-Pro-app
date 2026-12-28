/**
 * Loads the four analytics reports. "The account cannot answer this yet" is
 * kept apart from "the request failed": only the second is worth a retry.
 */

import { fetchJson } from "@/components/financial/useLoad";
import type {
  ConcentrationReport,
  TimeHorizon,
} from "@/lib/investments/types/advanced-analytics.types";

export type Report<T> =
  | { status: "ready"; data: T }
  | { status: "unavailable"; note: string };

export type Overview =
  | { hasHoldings: false }
  | {
      hasHoldings: true;
      portfolioId: string;
      concentration: Report<ConcentrationReport>;
    };

const REPORT_URLS = {
  risk: "/api/investments/analytics/risk",
  diversification: "/api/investments/analytics/diversification",
  correlation: "/api/investments/analytics/correlation",
  rebalance: "/api/investments/analytics/rebalance",
} as const;

const HTTP_NOT_FOUND = 404;
const HTTP_UNPROCESSABLE = 422;

const NOTES: Record<string, string> = {
  insufficient_holdings:
    "This compares holdings with each other, so it needs at least two.",
  insufficient_prices:
    "There isn't enough price history for one or more of your holdings yet.",
};
const NO_HOLDINGS_NOTE = "Add a holding to see this.";

export async function loadReport<T>(
  report: keyof typeof REPORT_URLS,
  portfolioId: string,
  timeHorizon?: TimeHorizon,
): Promise<Report<T>> {
  const query = new URLSearchParams({ portfolioId });
  if (timeHorizon) query.set("timeHorizon", timeHorizon);

  const response = await fetch(`${REPORT_URLS[report]}?${query}`);
  if (response.status === HTTP_NOT_FOUND) {
    return { status: "unavailable", note: NO_HOLDINGS_NOTE };
  }
  if (response.status === HTTP_UNPROCESSABLE) {
    const { reason } = (await response.json()) as { reason?: string };
    const note = reason ? NOTES[reason] : undefined;
    if (note) return { status: "unavailable", note };
  }
  if (!response.ok) throw new Error(`${report} answered ${response.status}`);

  const { data } = (await response.json()) as { data: T };
  return { status: "ready", data };
}

export async function loadOverview(): Promise<Overview> {
  const { portfolioId } = await fetchJson<{ portfolioId: string | null }>(
    "/api/investments/portfolio/default",
  );
  if (!portfolioId) return { hasHoldings: false };

  const concentration = await loadReport<ConcentrationReport>(
    "diversification",
    portfolioId,
  );
  if (
    concentration.status === "unavailable" &&
    concentration.note === NO_HOLDINGS_NOTE
  ) {
    return { hasHoldings: false };
  }
  return { hasHoldings: true, portfolioId, concentration };
}

/** Turns "real_estate" into "Real estate". */
export function sectorName(sector: string): string {
  if (sector === "unclassified") return "Sector not known";
  const words = sector.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
