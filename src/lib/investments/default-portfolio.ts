/**
 * The portfolio a holding lands in when the caller does not name one: the
 * oldest, matching GET /api/investments/portfolio/default.
 */

import type { getServiceRoleClient } from "@/lib/supabase/service-role";

type ServiceClient = ReturnType<typeof getServiceRoleClient>;

const FIRST_PORTFOLIO_NAME = "My portfolio";

/** `investment_holdings.portfolio_id` is required, so a first holding needs one made. */
export async function ensureDefaultPortfolio(
  supabase: ServiceClient,
  userId: string,
): Promise<string> {
  const { data: existing, error: readError } = await supabase
    .from("investment_portfolios")
    .select("id")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (readError) throw readError;
  if (existing) return existing.id;

  const { data: created, error: createError } = await supabase
    // idor-audit: pk-owner-checked — INSERT writes `user_id` from the authenticated caller
    .from("investment_portfolios")
    .insert({ user_id: userId, name: FIRST_PORTFOLIO_NAME })
    .select("id")
    .single();
  if (createError) throw createError;
  return created.id;
}
