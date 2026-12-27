/**
 * Paper Trading Positions API Route
 *
 * GET - List all positions or get a single position by symbol
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { getPaperTradingEngine } from "@/lib/trading/paper/PaperTradingEngine";
import { paperEngineErrorResponse } from "@/lib/trading/paper/route-errors";

// ============================================================================
// GET - List Positions
// ============================================================================

export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    const engine = getPaperTradingEngine();
    const account = await engine.getAccount(user.id);

    if (!account) {
      return NextResponse.json(
        { error: "No paper trading account found" },
        { status: 404 },
      );
    }

    const symbol = request.nextUrl.searchParams.get("symbol");

    if (symbol) {
      const position = await engine.getPosition(account.id, symbol);
      if (!position) {
        return NextResponse.json(
          { error: `No position found for ${symbol}` },
          { status: 404 },
        );
      }
      return NextResponse.json({ success: true, data: position });
    }

    const positions = await engine.getPositions(account.id);
    return NextResponse.json({ success: true, data: positions });
  } catch (error) {
    // A position is valued at a live quote or not at all: no stand-in price.
    return paperEngineErrorResponse(error, {
      unpriced:
        "Market prices are unavailable right now, so your positions can't be valued. Try again in a few minutes.",
      failure: "Failed to fetch paper positions",
    });
  }
});
