/**
 * Individual Holding API
 *
 * GET /api/investments/holdings/[id] - Get single holding
 * PATCH /api/investments/holdings/[id] - Update holding
 * DELETE /api/investments/holdings/[id] - Delete holding
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { getServiceRoleClient } from "@/lib/supabase/service-role";

import {
  HoldingUpdateSchema,
  readPosition,
  toHolding,
  toPositionColumns,
} from "@/lib/investments/holding-record";

const supabase = getServiceRoleClient();

export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    const id = request.nextUrl.pathname.split("/").pop() ?? "";
    const { data, error } = await supabase
      .from("investment_holdings")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (error || !data) {
      return NextResponse.json(
        { success: false, error: "Holding not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, data: toHolding(data) });
  } catch (_error) {
    // HoldingsRoute error: Failed to get holding
    void _error;
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
});

export const PATCH = withAuth(async (request: NextRequest, user: AuthedUser) => {
  const parsed = HoldingUpdateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0].message },
      { status: 400 },
    );
  }

  try {
    const id = request.nextUrl.pathname.split("/").pop() ?? "";
    const { data: held, error: readError } = await supabase
      .from("investment_holdings")
      .select("quantity, average_cost, current_price")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (readError) throw readError;

    const position = held && readPosition(held);
    // The write is scoped to the caller as well (id AND user_id): the WHERE
    // clause is the authorization, not the read above.
    const { data, error } = position
      ? await supabase
          .from("investment_holdings")
          .update({
            ...toPositionColumns({
              quantity: parsed.data.shares ?? position.quantity,
              averageCost: parsed.data.averageCostBasis ?? position.averageCost,
              currentPrice: position.currentPrice,
            }),
            updated_at: new Date().toISOString(),
          })
          .eq("id", id)
          .eq("user_id", user.id)
          .select()
          .maybeSingle()
      : { data: null, error: null };
    if (error) throw error;

    if (!data) {
      return NextResponse.json(
        { success: false, error: "Holding not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, data: toHolding(data) });
  } catch (error) {
    console.error("Holding update failed:", error);
    return NextResponse.json(
      { success: false, error: "We could not save that holding." },
      { status: 500 },
    );
  }
});

export const DELETE = withAuth(
  async (request: NextRequest, user: AuthedUser) => {
  try {
    const id = request.nextUrl.pathname.split("/").pop() ?? "";

    // The delete is scoped to the caller (id AND user_id): a holding owned by
    // another user matches 0 rows. `.select()` lets us detect that and return
    // 404 instead of a misleading success. The WHERE clause IS the authz check.
    const { data, error } = await supabase
      .from("investment_holdings")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id");

    if (error) throw error;

    if (!data || data.length === 0) {
      return NextResponse.json(
        { success: false, error: "Holding not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, message: "Holding deleted" });
  } catch (_error) {
    // HoldingsRoute error: Failed to delete holding
    void _error;
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
  },
);
