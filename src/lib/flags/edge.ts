/**
 * Edge-safe feature-flag reader.
 *
 * `src/lib/flags/index.ts` reads flags through `@supabase/supabase-js`, which
 * is not safe to bundle into the Next.js Edge runtime (it pulls in Node-only
 * dependencies). The AUTH-04 middleware kill-switch needs to read exactly one
 * flag — `auth.deny_by_default` — from inside the Edge middleware, so this
 * module reads it via `fetch` against the Supabase PostgREST endpoint instead.
 *
 * `fetch` is Edge-safe. The `feature_flags` table is service-role-only
 * (see migration 20260516000000_feature_flags.sql), so the service-role key is
 * sent as the `apikey`/`Authorization` header — server-only env, never exposed
 * to the client because middleware runs server-side.
 *
 * Read failures are told apart from an OFF flag (R-SEC-02, G-002). The old
 * reader returned `false` for both, so in production a Supabase blip, a
 * missing env var or a deleted row silently switched deny-by-default off.
 * `shouldEnforceDenyByDefault` now fails closed in production: if the flag
 * cannot be read, every unlisted /api/* route requires a session. Outside
 * production an unreadable flag still means off, so a dev without a local
 * stack is not locked out. `isFlagEnabledEdge` keeps its old meaning (any
 * failure reads as false) for callers that want exactly that.
 */

import type { FlagKey } from "./types";

const CACHE_TTL_MS = 1_000;
const cache = new Map<FlagKey, { value: boolean; at: number }>();

export type EdgeFlagReadFailure = "missing_env" | "http_error" | "network_error" | "missing_row" | "malformed_row";

export type EdgeFlagRead =
  | { ok: true; enabled: boolean }
  | { ok: false; reason: EdgeFlagReadFailure };

const failed = (reason: EdgeFlagReadFailure): EdgeFlagRead => ({ ok: false, reason });

/**
 * Reads a single feature flag via the Edge-safe PostgREST `fetch` path and
 * says whether the read itself worked. Only successful reads are cached.
 */
export async function readFlagEdge(key: FlagKey): Promise<EdgeFlagRead> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return { ok: true, enabled: hit.value };

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return failed("missing_env");

  try {
    const endpoint = `${url}/rest/v1/feature_flags?key=eq.${encodeURIComponent(
      key,
    )}&select=enabled`;
    const res = await fetch(endpoint, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    if (!res.ok) return failed("http_error");

    const rows = (await res.json()) as unknown;
    if (!Array.isArray(rows) || rows.length === 0) return failed("missing_row");
    const enabled = (rows[0] as { enabled?: unknown }).enabled;
    if (typeof enabled !== "boolean") return failed("malformed_row");

    cache.set(key, { value: enabled, at: Date.now() });
    return { ok: true, enabled };
  } catch {
    return failed("network_error");
  }
}

/**
 * Reads a single feature flag; any read failure counts as OFF.
 */
export async function isFlagEnabledEdge(key: FlagKey): Promise<boolean> {
  const read = await readFlagEdge(key);
  return read.ok && read.enabled;
}

/**
 * Whether the middleware enforces a session on unlisted /api/* routes.
 * The flag decides when it can be read. When it cannot, production enforces
 * (fail closed) and every other environment does not.
 */
export async function shouldEnforceDenyByDefault(): Promise<boolean> {
  const read = await readFlagEdge("auth.deny_by_default");
  if (read.ok) return read.enabled;
  const production = process.env.NODE_ENV === "production";
  console.error("[ALERT] deny_by_default_flag_unreadable", {
    alert: "deny_by_default_flag_unreadable",
    reason: read.reason,
    enforcing: production,
  });
  return production;
}

/** Test-only: clears the in-process flag cache. */
export function __clearEdgeFlagCache(): void {
  cache.clear();
}
