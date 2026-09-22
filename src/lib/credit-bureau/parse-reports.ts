import type { CreditReport } from "@/types/credit-bureau";

/**
 * Flatten `GET /api/credit-bureau/report` into the list this page renders.
 *
 * The route answers `{ success, data }`, and `data` is one of two shapes: a
 * single `BureauResponse<CreditReport>` when a `bureau` is requested, or a
 * `{ experian?, equifax?, transunion? }` map of them when one is not. This
 * page requests neither, so it gets the map.
 *
 * It used to read `.reports` — a key no branch returns — so `nextReports` was
 * always `[]` and the page always rendered its empty state. A user with three
 * pulled reports saw the same screen as a user with none.
 *
 * A bureau that failed carries `success: false` and no `data`; those are
 * dropped rather than rendered as blank cards.
 */
export function parseReports(json: unknown): CreditReport[] {
  if (typeof json !== "object" || json === null) return [];
  const data = (json as { data?: unknown }).data;
  if (typeof data !== "object" || data === null) return [];

  const unwrap = (v: unknown): CreditReport | null => {
    if (typeof v !== "object" || v === null) return null;
    const r = v as { success?: unknown; data?: unknown };
    if (r.success !== true) return null;
    return r.data && typeof r.data === "object" ? (r.data as CreditReport) : null;
  };

  const single = unwrap(data);
  if (single) return [single];

  return Object.values(data as Record<string, unknown>)
    .map(unwrap)
    .filter((r): r is CreditReport => r !== null);
}
