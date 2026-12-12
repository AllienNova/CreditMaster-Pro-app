/**
 * Fynvita Mobile Disputes API Service
 * Handles all dispute-related API calls including AI-powered letter generation
 */

import { api } from "./client";
import type { InquiryBureau } from "./creditRepair";
import type {
  Dispute,
  DisputeStatus,
  DisputeTemplate,
  DisputeTemplateCategory,
  DisputeStrategy,
  DisputeReason,
  StrategyRecommendation,
  ApiResponse,
  PaginatedResponse,
} from "./types";

// Dispute Types
export interface DisputeCreateInput {
  bureau: "experian" | "equifax" | "transunion";
  itemType: string;
  creditorName: string;
  accountNumber?: string;
  disputeReason: string;
  documents?: string[];
}

export interface DisputeUpdateInput {
  status?: Dispute["status"];
  letterContent?: string;
  documents?: string[];
  outcome?: Dispute["outcome"];
  responseDetails?: string;
  followUpDate?: string;
}

// --- Web -> mobile adapter ---------------------------------------------------
// The web GET /api/disputes route (src/app/api/disputes/route.ts, backed by
// disputeServiceDB.mapToDispute) returns items shaped with `itemDescription`
// and `reason`, whereas the mobile Dispute type expects `creditorName` and
// `disputeReason`. Left unmapped those fields are `undefined` at runtime —
// which is why the disputes list renders an empty description. This adapter
// bridges the two shapes. The server sends no update time, so there is none.

const MOBILE_DISPUTE_STATUSES: readonly DisputeStatus[] = [
  "draft",
  "pending",
  "in_progress",
  "ready",
  "sent",
  "under_review",
  "resolved",
  "rejected",
  "deleted",
];

/** Raw dispute item as returned by the web API (tolerant of both field names). */
export interface WebDispute {
  id: string;
  userId?: string;
  bureau: Dispute["bureau"];
  status?: string;
  itemType?: string;
  itemDescription?: string;
  creditorName?: string;
  accountNumber?: string;
  reason?: string;
  disputeReason?: string;
  letterContent?: string;
  documents?: string[];
  createdAt: string;
  sentAt?: string;
  resolvedAt?: string;
  outcome?: Dispute["outcome"];
  responseDetails?: string;
  followUpDate?: string;
}

function normalizeDisputeStatus(status: string | undefined): DisputeStatus {
  return status &&
    (MOBILE_DISPUTE_STATUSES as readonly string[]).includes(status)
    ? (status as DisputeStatus)
    : "pending";
}

/**
 * Map a web dispute payload onto the mobile Dispute shape. Web uses
 * `itemDescription`/`reason`; mobile uses `creditorName`/`disputeReason`. No
 * values are fabricated — absent optional fields stay undefined.
 */
export function mapWebDispute(raw: WebDispute): Dispute {
  return {
    id: raw.id,
    userId: raw.userId ?? "",
    bureau: raw.bureau,
    status: normalizeDisputeStatus(raw.status),
    itemType: raw.itemType ?? "",
    creditorName: raw.creditorName ?? raw.itemDescription ?? "",
    accountNumber: raw.accountNumber,
    disputeReason: raw.disputeReason ?? raw.reason ?? "",
    letterContent: raw.letterContent,
    documents: raw.documents,
    createdAt: raw.createdAt,
    sentAt: raw.sentAt,
    resolvedAt: raw.resolvedAt,
    outcome: raw.outcome,
    responseDetails: raw.responseDetails,
    followUpDate: raw.followUpDate,
  };
}

/**
 * One dispute from the server, adapted like getAll's items. Every route that
 * answers with one dispute (create, the detail read, update, send) sends the web
 * shape, and these were passed through raw, so the detail screen showed no
 * creditor and no reason, and a new dispute joined the list without either.
 */
async function oneDispute(request: Promise<ApiResponse<WebDispute>>): Promise<ApiResponse<Dispute>> {
  const { data, ...rest } = await request;
  return rest.success && data ? { ...rest, data: mapWebDispute(data) } : rest;
}

// Dispute CRUD Endpoints
export const disputeApi = {
  /**
   * Get all disputes for current user
   */
  getAll: async (params?: {
    page?: number;
    limit?: number;
    status?: string;
    bureau?: string;
  }): Promise<ApiResponse<PaginatedResponse<Dispute>>> => {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.append("page", params.page.toString());
    if (params?.limit) queryParams.append("limit", params.limit.toString());
    if (params?.status) queryParams.append("status", params.status);
    if (params?.bureau) queryParams.append("bureau", params.bureau);
    const query = queryParams.toString();
    const res = await api.get<PaginatedResponse<WebDispute>>(
      `/disputes${query ? `?${query}` : ""}`,
    );
    // Adapt the web dispute items onto the mobile Dispute shape without
    // fabricating anything; pass failures straight through.
    if (res.success && res.data) {
      const items = Array.isArray(res.data.items)
        ? res.data.items.map(mapWebDispute)
        : [];
      return { success: true, data: { ...res.data, items } };
    }
    return { success: false, error: res.error };
  },

  /**
   * Get single dispute by ID
   */
  getById: (disputeId: string) => oneDispute(api.get<WebDispute>(`/disputes/${encodeURIComponent(disputeId)}`)),

  /**
   * Create a new dispute
   */
  create: (dispute: DisputeCreateInput) =>
    oneDispute(api.post<WebDispute>("/disputes", dispute)),

  /**
   * Update an existing dispute
   */
  update: (disputeId: string, updates: DisputeUpdateInput) =>
    oneDispute(api.patch<WebDispute>(`/disputes/${encodeURIComponent(disputeId)}`, updates)),

  /**
   * Delete a dispute
   */
  delete: (disputeId: string) =>
    api.delete<{ success: boolean }>(`/disputes/${encodeURIComponent(disputeId)}`),

  /**
   * Mark dispute as sent
   */
  markAsSent: (disputeId: string, sentDate?: string) =>
    oneDispute(
      api.patch<WebDispute>(`/disputes/${encodeURIComponent(disputeId)}/send`, {
        sentDate: sentDate || new Date().toISOString(),
      }),
    ),

  /**
   * Send dispute (alias for markAsSent)
   */
  send: (disputeId: string) =>
    oneDispute(
      api.patch<WebDispute>(`/disputes/${encodeURIComponent(disputeId)}/send`, {
        sentDate: new Date().toISOString(),
      }),
    ),

  /**
   * Get dispute statistics
   */
  getStats: () =>
    api.get<{
      total: number;
      byStatus: Record<string, number>;
      byBureau: Record<string, number>;
      successRate: number;
      avgResolutionDays: number;
    }>("/disputes/stats"),
};

/** A strategy letter: the strategy's declared inputs and its recipient (ADR-0020). */
export interface StrategyLetterRequest {
  strategyId: string;
  variables: Record<string, string>;
  /** For a letter to a bureau. */
  bureau?: InquiryBureau;
  /** For a letter to a company: its mailing address. */
  recipientAddress?: string;
  /** The account's last four digits, for the reference line. */
  accountNumber?: string;
}

/** A template letter: the template's declared inputs and the bureau it goes to (ADR-0020). */
export interface TemplateLetterRequest {
  templateId: string;
  variables: Record<string, string>;
  bureau: InquiryBureau;
  /** The account's last four digits, for a template that names the account. */
  accountNumber?: string;
}

/** What an AI-written dispute letter is written from (ADR-0019). */
export interface AiLetterRequest {
  bureau: InquiryBureau;
  itemType?: string;
  itemDescription: string;
  /** Why the consumer disputes the item, in their words. */
  reason: string;
}

// A letter can take the model well past the client's usual 30 seconds.
const LETTER_TIMEOUT_MS = 120_000;

/** The device's own day as YYYY-MM-DD, which the route accepts within UTC-12..+14. */
function localCalendarDate(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

// AI Letter Generation Endpoints
export const disputeLetterApi = {
  /**
   * POST /api/disputes/generate in AI mode. The server signs the letter with
   * the profile's name and mailing address and asks the model for the body
   * only, so none of them is sent from here; it answers 422
   * `profile_incomplete` when the profile cannot sign it.
   *
   * A letter costs credits, so the request is never queued offline or retried:
   * a replay could write and charge for a letter nobody sees.
   */
  writeAiLetter: (request: AiLetterRequest) =>
    api.post<{ disputeLetter: string; mode: "ai"; timestamp: string }>(
      "/disputes/generate",
      { mode: "ai", ...request, letterDate: localCalendarDate(new Date()) },
      { offlineSupport: false, retryCount: 0, timeout: LETTER_TIMEOUT_MS },
    ),

  /**
   * POST /api/disputes/generate in template mode: the server fills the
   * template's declared inputs and its frame (the profile's name and address,
   * the date, the bureau's dispute address) and calls no model, so it costs
   * nothing; it answers 422 `profile_incomplete` when the profile cannot sign.
   * Never queued offline: a replay writes a letter for a screen that is gone.
   */
  writeTemplateLetter: ({ templateId, ...request }: TemplateLetterRequest) =>
    api.post<{
      disputeLetter: string;
      mode: "template";
      template: { id: string; name: string };
      timestamp: string;
    }>(
      "/disputes/generate",
      { mode: "template", templateId, ...request, letterDate: localCalendarDate(new Date()) },
      { offlineSupport: false },
    ),

  /**
   * POST /api/disputes/generate in strategy mode: the model writes the body
   * from the strategy's declared inputs, and the server signs and addresses
   * it. It writes a letter and files nothing.
   *
   * A letter costs credits, so the request is never queued offline or retried:
   * a replay could write and charge for a letter nobody sees.
   */
  writeStrategyLetter: ({ strategyId, ...request }: StrategyLetterRequest) =>
    api.post<{
      disputeLetter: string;
      mode: "strategy";
      strategy: { id: string; name: string };
      timestamp: string;
    }>(
      "/disputes/generate",
      { mode: "strategy", strategyId, ...request, letterDate: localCalendarDate(new Date()) },
      { offlineSupport: false, retryCount: 0, timeout: LETTER_TIMEOUT_MS },
    ),

  /**
   * Get strategy recommendations based on scenario
   */
  getStrategyRecommendations: (scenario: {
    disputeType: string;
    previousAttempts?: number;
    hasEvidence?: boolean;
    accountAge?: number;
    isCollection?: boolean;
    hasRelationship?: boolean;
  }) =>
    api.post<{ recommendations: StrategyRecommendation[] }>(
      "/disputes/recommend-strategy",
      scenario,
    ),

  /**
   * Save generated letter to dispute
   */
  saveLetter: (disputeId: string, letterContent: string) =>
    api.patch<Dispute>(`/disputes/${encodeURIComponent(disputeId)}`, { letterContent }),
};

// Templates and Strategies Endpoints
export const disputeResourcesApi = {
  /**
   * Get all available templates
   */
  getTemplates: (category?: string) =>
    api.get<{ templates: DisputeTemplate[]; categories: DisputeTemplateCategory[] }>(
      `/disputes/templates${category ? `?category=${encodeURIComponent(category)}` : ""}`,
      { enableCache: true, cacheTime: 30 * 60 * 1000 }, // Cache for 30 minutes
    ),

  /**
   * Get single template by ID
   */
  getTemplate: (templateId: string) =>
    api.get<{ template: DisputeTemplate }>(`/disputes/templates/${encodeURIComponent(templateId)}`),

  /**
   * Get all available strategies
   */
  getStrategies: (difficulty?: string) =>
    api.get<{ strategies: DisputeStrategy[] }>(
      `/disputes/strategies${difficulty ? `?difficulty=${encodeURIComponent(difficulty)}` : ""}`,
      { enableCache: true, cacheTime: 30 * 60 * 1000 },
    ),

  /**
   * Get single strategy by ID
   */
  /**
   * The route wraps it: `data: { strategy: ... }`
   * (src/app/api/disputes/strategies/[id]/route.ts:44-46). Declaring a bare
   * DisputeStrategy here meant callers read `res.data.name` off an object
   * that only has `strategy`.
   */
  getStrategy: (strategyId: string) =>
    api.get<{ strategy: DisputeStrategy }>(
      `/disputes/strategies/${encodeURIComponent(strategyId)}`,
    ),

  /**
   * Get all available dispute reasons
   */
  getReasons: () =>
    api.get<{ reasons: DisputeReason[] }>("/disputes/reasons", {
      enableCache: true,
      cacheTime: 60 * 60 * 1000, // Cache for 1 hour
    }),
};

export default {
  disputes: disputeApi,
  letters: disputeLetterApi,
  resources: disputeResourcesApi,
};

// ---------------------------------------------------------------------------
// Dispute analytics — derived from the caller's OWN disputes
// ---------------------------------------------------------------------------
// app/analytics/disputes.tsx rendered three fixtures with no request: 24
// disputes with 18 successful, a per-type table topped by "Late Payments 8,
// 87% success", and six months of filed/resolved counts. Every user saw the
// same imagined dispute history, including users who had never filed one.
//
// There is no aggregates endpoint, and there does not need to be: GET
// /api/disputes returns the caller's disputes, user-scoped server-side, and
// every figure the screen showed is a count over that list. Deriving them here
// keeps the arithmetic in one testable place rather than inside a component.

export interface DisputeStats {
  total: number;
  successful: number;
  pending: number;
  rejected: number;
}

export interface DisputeByType {
  type: string;
  count: number;
  /**
   * Resolved as a percentage of that type — null when NOTHING of that type
   * has been decided yet. Zero would read as "we tried and failed"; null is
   * "still open". The count travels beside it so a reader can see that a
   * 100% is 1 of 1.
   */
  successRate: number | null;
  resolved: number;
}

export interface DisputeMonthPoint {
  /** "Aug 2026" — the real month, not a fixed six-month window. */
  month: string;
  filed: number;
  resolved: number;
}

export interface DisputeAnalytics {
  stats: DisputeStats;
  byType: DisputeByType[];
  monthly: DisputeMonthPoint[];
}

/**
 * "resolved" is the only status that means the dispute finished in the user's
 * favour. `outcome` distinguishes removed/updated/verified, but a dispute can
 * be resolved with the item VERIFIED — which is a loss — so status alone would
 * overcount. Where outcome is present it decides; where it is absent, a
 * resolved dispute counts as successful, which is what the status means.
 */
function isSuccessful(d: Dispute): boolean {
  if (d.status !== "resolved") return false;
  if (!d.outcome) return true;
  return d.outcome === "removed" || d.outcome === "updated";
}

/** Everything that has not been decided yet. */
const OPEN_STATUSES: readonly string[] = [
  "draft",
  "pending",
  "in_progress",
  "ready",
  "sent",
  "under_review",
];

/**
 * "Jun 2026" from an ISO timestamp, bucketed in UTC.
 *
 * timeZone: "UTC" is load-bearing. toLocaleDateString defaults to the DEVICE's
 * zone, so a dispute created at 2026-06-01T00:00:00Z renders as "May 2026" for
 * every user west of UTC — the whole of the Americas. The stored timestamps
 * are UTC, so the buckets must be too, or the same dispute appears in
 * different months depending on where the phone is.
 */
function monthKey(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function summarizeDisputes(disputes: Dispute[]): DisputeAnalytics {
  const stats: DisputeStats = {
    total: disputes.length,
    successful: disputes.filter(isSuccessful).length,
    pending: disputes.filter((d) => OPEN_STATUSES.includes(d.status)).length,
    rejected: disputes.filter((d) => d.status === "rejected").length,
  };

  const byTypeMap = new Map<string, { count: number; resolved: number; won: number }>();
  for (const d of disputes) {
    // An untyped dispute is grouped honestly rather than dropped from the
    // table — dropping it would make the type counts fail to sum to the total.
    const key = d.itemType || "Uncategorised";
    const entry = byTypeMap.get(key) ?? { count: 0, resolved: 0, won: 0 };
    entry.count += 1;
    if (d.status === "resolved" || d.status === "rejected") entry.resolved += 1;
    if (isSuccessful(d)) entry.won += 1;
    byTypeMap.set(key, entry);
  }

  const byType: DisputeByType[] = [...byTypeMap.entries()]
    .map(([type, e]) => ({
      type,
      count: e.count,
      resolved: e.resolved,
      successRate: e.resolved > 0 ? Math.round((e.won / e.resolved) * 100) : null,
    }))
    .sort((a, b) => b.count - a.count);

  // Months that actually contain activity, in order. The fixture hardcoded
  // Jul..Dec, so a user who filed nothing still saw a six-month chart.
  const monthMap = new Map<string, { filed: number; resolved: number; sort: number }>();
  const bump = (iso: string | undefined, field: "filed" | "resolved") => {
    if (!iso) return;
    const key = monthKey(iso);
    if (!key) return;
    const entry = monthMap.get(key) ?? {
      filed: 0,
      resolved: 0,
      sort: new Date(iso).getTime(),
    };
    entry[field] += 1;
    entry.sort = Math.min(entry.sort, new Date(iso).getTime());
    monthMap.set(key, entry);
  };
  for (const d of disputes) {
    bump(d.createdAt, "filed");
    bump(d.resolvedAt, "resolved");
  }

  const monthly: DisputeMonthPoint[] = [...monthMap.entries()]
    .sort((a, b) => a[1].sort - b[1].sort)
    .map(([month, e]) => ({ month, filed: e.filed, resolved: e.resolved }));

  return { stats, byType, monthly };
}
