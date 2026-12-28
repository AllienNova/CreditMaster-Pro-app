/**
 * Marketplace reads.
 *
 * The first marketplace migration (20251218000000) inserted sample companies
 * with invented ratings, review counts, BBB grades and a "verified" flag. No
 * server code computes any of those four, so they are not read here. The sample
 * companies all use an example.com website. That domain is reserved for
 * documentation (RFC 2606), so a company listed there does not exist and is
 * never offered to a reader. The web app applies the same rule in
 * src/components/marketplace/listings.ts.
 *
 * A read that fails, or answers in a shape we do not know, is returned as a
 * failure. It is never turned into an empty list.
 */

import api from "./client";
import type { ApiResponse } from "./types";

// ============================================================================
// TYPES
// ============================================================================

/** What GET /marketplace/products sends. It does not include the seller. */
export interface MarketplaceProduct {
  id: string;
  providerId: string;
  name: string;
  description: string | null;
  category: string;
  price: number;
  priceType: "one_time" | "monthly" | "yearly";
  features: Record<string, unknown>;
}

/** A company that is listed, with only the fields that have a real source. */
export interface MarketplaceProvider {
  id: string;
  name: string;
  description: string | null;
  website: string | null;
}

/** What GET /marketplace/tradelines sends, less its invented score impact. */
export interface MarketplaceTradeline {
  id: string;
  providerId: string;
  creditLimit: number | null;
  ageMonths: number | null;
  utilization: number | null;
  price: number | null;
  bureausReporting: string[];
  available: boolean;
}

export type WithSeller<T> = T & { seller: MarketplaceProvider };

export interface Challenge {
  id: string;
  name: string;
  description: string;
  type: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  goalValue: number | null;
  goalUnit: string | null;
  participants: number | null;
  xpReward: number | null;
  userJoined: boolean;
  userProgress?: number | null;
}

// ============================================================================
// HELPERS
// ============================================================================

type Row = Record<string, unknown>;

const CACHED = { enableCache: true, cacheTime: 5 * 60 * 1000 };

/** Host of a web address. React Native's URL does not implement `hostname`. */
const HOST = /^[a-z][a-z0-9+.-]*:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i;
const RESERVED_HOST = /(^|\.)example\.(com|net|org)$/i;

function isReservedWebsite(website: string | null): boolean {
  const host = website?.trim().match(HOST)?.[1];
  return host !== undefined && RESERVED_HOST.test(host);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Numeric columns can arrive as strings. Null when there is no figure. */
function figure(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function failure<T>(error?: ApiResponse<unknown>["error"]): ApiResponse<T> {
  return {
    success: false,
    error: error ?? {
      code: "UNEXPECTED_RESPONSE",
      message: "The marketplace sent an answer we could not read.",
    },
  };
}

async function readRows(endpoint: string): Promise<ApiResponse<Row[]>> {
  const res = await api.get<Row[]>(endpoint, CACHED);
  if (!res.success) return failure(res.error);
  if (!Array.isArray(res.data)) return failure();
  return { success: true, data: res.data };
}

/** Keeps the rows a listed company sells, and says who sells each one. */
function withSeller<T extends { providerId: string }>(
  rows: T[],
  sellers: MarketplaceProvider[],
): WithSeller<T>[] {
  const byId = new Map(sellers.map((seller) => [seller.id, seller]));
  return rows.flatMap((row) => {
    const seller = byId.get(row.providerId);
    return seller ? [{ ...row, seller }] : [];
  });
}

// ============================================================================
// API FUNCTIONS
// ============================================================================

/**
 * Listed companies. Provider categories are tradeline, credit_repair,
 * monitoring, education, legal and coaching.
 */
async function getProviders(
  category?: string,
): Promise<ApiResponse<MarketplaceProvider[]>> {
  const res = await readRows(
    category
      ? `/marketplace/providers?category=${encodeURIComponent(category)}`
      : "/marketplace/providers",
  );
  if (!res.success || !res.data) return failure(res.error);
  return {
    success: true,
    data: res.data
      .map((row) => ({
        id: String(row.id ?? ""),
        name: String(row.name ?? ""),
        description: text(row.description),
        website: text(row.website),
      }))
      .filter((row) => !isReservedWebsite(row.website)),
  };
}

/** Products in one category that a listed company sells. */
async function getProducts(
  category: string,
): Promise<ApiResponse<WithSeller<MarketplaceProduct>[]>> {
  const [products, sellers] = await Promise.all([
    readRows(`/marketplace/products?category=${encodeURIComponent(category)}`),
    getProviders(),
  ]);
  if (!products.success || !products.data) return failure(products.error);
  if (!sellers.success || !sellers.data) return failure(sellers.error);

  const rows = products.data.flatMap((row) => {
    const price = figure(row.price);
    // Without a price there is nothing to compare, and $0 would be a claim.
    if (price === null) return [];
    return [
      {
        id: String(row.id ?? ""),
        providerId: String(row.providerId ?? ""),
        name: String(row.name ?? ""),
        description: text(row.description),
        category: String(row.category ?? category),
        price,
        priceType: row.priceType as MarketplaceProduct["priceType"],
        features:
          row.features &&
          typeof row.features === "object" &&
          !Array.isArray(row.features)
            ? (row.features as Record<string, unknown>)
            : {},
      },
    ];
  });
  return { success: true, data: withSeller(rows, sellers.data) };
}

/** Tradelines that a listed company sells. */
async function getTradelines(): Promise<
  ApiResponse<WithSeller<MarketplaceTradeline>[]>
> {
  const [tradelines, sellers] = await Promise.all([
    readRows("/marketplace/tradelines"),
    getProviders(),
  ]);
  if (!tradelines.success || !tradelines.data) return failure(tradelines.error);
  if (!sellers.success || !sellers.data) return failure(sellers.error);

  const rows = tradelines.data.map((row) => ({
    id: String(row.id ?? ""),
    providerId: String(row.providerId ?? ""),
    creditLimit: figure(row.creditLimit),
    ageMonths: figure(row.ageMonths),
    utilization: figure(row.utilization),
    price: figure(row.price),
    bureausReporting: Array.isArray(row.bureausReporting)
      ? row.bureausReporting.map(String)
      : [],
    available: row.available === true,
  }));
  return { success: true, data: withSeller(rows, sellers.data) };
}

/** Challenges that are running now. Never cached: joining changes the answer. */
async function getChallenges(): Promise<ApiResponse<Challenge[]>> {
  const res = await api.get<{ challenges: Challenge[] }>(
    "/gamification/challenges?status=active",
  );
  if (!res.success) return failure(res.error);
  if (!Array.isArray(res.data?.challenges)) return failure();
  return { success: true, data: res.data.challenges };
}

/**
 * Joins the signed-in member to a challenge. Not queued offline and not
 * retried, so the screen never says "joined" before the server has.
 */
async function joinChallenge(id: string): Promise<ApiResponse<unknown>> {
  return api.post<unknown>(
    `/gamification/challenges/${encodeURIComponent(id)}/join`,
    undefined,
    { offlineSupport: false, retryCount: 0 },
  );
}

export const marketplaceApi = {
  getProviders,
  getProducts,
  getTradelines,
  getChallenges,
  joinChallenge,
};

export default marketplaceApi;
