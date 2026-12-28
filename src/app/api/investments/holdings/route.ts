/**
 * Investment Holdings API
 *
 * GET /api/investments/holdings - List all holdings
 * POST /api/investments/holdings - Add a holding, or add to one already held
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { ensureDefaultPortfolio } from "@/lib/investments/default-portfolio";
import {
  HoldingCreateSchema,
  addToPosition,
  readPosition,
  sortHoldings,
  toHolding,
  toPositionColumns,
  type HoldingRow,
} from "@/lib/investments/holding-record";
import type { HoldingCreateInput } from "@/lib/investments/types/portfolio.types";

const supabase = getServiceRoleClient();

function failure(status: number, error: string): NextResponse {
  return NextResponse.json({ success: false, error }, { status });
}

export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    const params = request.nextUrl.searchParams;
    const assetType = params.get("assetType");

    let query = supabase
      .from("investment_holdings")
      .select("*")
      .eq("user_id", user.id);
    if (assetType) query = query.eq("asset_type", assetType);
    const { data, error } = await query;
    if (error) throw error;

    const holdings = sortHoldings(
      ((data ?? []) as HoldingRow[]).map(toHolding),
      params.get("sortBy") ?? "symbol",
      params.get("sortDir") ?? "asc",
    );
    return NextResponse.json({
      success: true,
      data: holdings,
      total: holdings.length,
    });
  } catch (error) {
    console.error("Holdings read failed:", error);
    return failure(500, "We could not load your holdings.");
  }
});

async function findHeld(
  userId: string,
  symbol: string,
): Promise<HoldingRow | null> {
  const { data, error } = await supabase
    .from("investment_holdings")
    .select("*")
    .eq("user_id", userId)
    .eq("symbol", symbol)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as HoldingRow | null;
}

async function addShares(
  held: HoldingRow,
  userId: string,
  input: HoldingCreateInput,
): Promise<HoldingRow> {
  const position = addToPosition(readPosition(held), input);
  const { data, error } = await supabase
    .from("investment_holdings")
    .update({
      ...toPositionColumns(position),
      updated_at: new Date().toISOString(),
    })
    .eq("id", held.id)
    .eq("user_id", userId)
    .select()
    .single();
  if (error) throw error;
  return data as HoldingRow;
}

async function createHolding(
  userId: string,
  input: HoldingCreateInput,
): Promise<HoldingRow> {
  const portfolioId = await ensureDefaultPortfolio(supabase, userId);
  const { data, error } = await supabase
    // idor-audit: pk-owner-checked — INSERT writes `user_id` from the authenticated caller
    .from("investment_holdings")
    .insert({
      portfolio_id: portfolioId,
      user_id: userId,
      symbol: input.symbol,
      name: input.name || input.symbol,
      asset_type: input.assetType,
      sector: input.sector || null,
      ...toPositionColumns({
        quantity: input.shares,
        averageCost: input.averageCostBasis,
        currentPrice: null,
      }),
    })
    .select()
    .single();
  if (error) throw error;
  return data as HoldingRow;
}

export const POST = withAuth(async (request: NextRequest, user: AuthedUser) => {
  const parsed = HoldingCreateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return failure(400, parsed.error.issues[0].message);
  }

  try {
    const held = await findHeld(user.id, parsed.data.symbol);
    if (held) {
      return NextResponse.json({
        success: true,
        data: toHolding(await addShares(held, user.id, parsed.data)),
        message: "Holding updated with new shares",
      });
    }
    return NextResponse.json(
      {
        success: true,
        data: toHolding(await createHolding(user.id, parsed.data)),
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Holding save failed:", error);
    return failure(500, "We could not save that holding.");
  }
});
