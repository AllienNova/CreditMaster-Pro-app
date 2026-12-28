/**
 * Reads marketplace providers for the listing screens.
 *
 * The first marketplace migration (20251218000000) inserted sample companies
 * with invented ratings, review counts, BBB grades and a "verified" flag. No
 * code computes any of those four, so they are not read here. The sample
 * companies themselves all use an example.com website. That domain is reserved
 * for documentation (RFC 2606), so a company listed there does not exist and
 * is never offered to a reader.
 */
export interface Listing {
  id: string;
  name: string;
  description: string | null;
  website: string | null;
}

const RESERVED_HOST = /(^|\.)example\.(com|net|org)$/i;

function isReservedWebsite(website: string | null): boolean {
  if (!website) return false;
  try {
    return RESERVED_HOST.test(new URL(website).hostname);
  } catch {
    return false;
  }
}

const text = (value: unknown) =>
  typeof value === "string" && value.trim() ? value : null;

/** Throws when the read fails, so a failure is never shown as an empty list. */
export async function fetchListings(category: string): Promise<Listing[]> {
  const res = await fetch(
    `/api/marketplace/providers?category=${encodeURIComponent(category)}`,
  );
  const json: unknown = await res.json().catch(() => null);
  const data = (json as { data?: unknown } | null)?.data;
  if (!res.ok || !Array.isArray(data)) {
    throw new Error("Marketplace providers could not be read");
  }
  return (data as Record<string, unknown>[])
    .map((row) => ({
      id: String(row.id ?? ""),
      name: String(row.name ?? ""),
      description: text(row.description),
      website: text(row.website),
    }))
    .filter((row) => !isReservedWebsite(row.website));
}

/** Keeps the rows sold by a listed provider, and says who sells each one. */
export function withSeller<T extends { providerId: string }>(
  rows: T[],
  sellers: Listing[],
): (T & { seller: Listing })[] {
  const byId = new Map(sellers.map((seller) => [seller.id, seller]));
  return rows.flatMap((row) => {
    const seller = byId.get(row.providerId);
    return seller ? [{ ...row, seller }] : [];
  });
}
