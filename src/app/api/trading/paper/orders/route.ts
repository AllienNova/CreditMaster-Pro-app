/**
 * Paper Trading Orders API Route
 *
 * GET    - List paper orders with filters
 * POST   - Place a new paper order
 * DELETE - Cancel a paper order
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { getPaperTradingEngine } from "@/lib/trading/paper/PaperTradingEngine";
import {
  PAPER_ORDER_TYPES,
  PAPER_SYMBOL_PATTERN,
} from "@/lib/trading/paper/paper-order-rules";
import { paperEngineErrorResponse } from "@/lib/trading/paper/route-errors";

/**
 * A paper order as this route accepts it. Only the types the engine can fill
 * honestly (PAPER_ORDER_TYPES); bracket legs and stops are not simulated, so
 * they are not accepted rather than stored and ignored. Unknown fields are
 * refused too: a stopPrice or stopLossPrice dropped in silence would leave
 * the user believing a stop protects the position.
 */
const PaperOrderBody = z
  .strictObject({
    symbol: z
      .string()
      .trim()
      .toUpperCase()
      .regex(PAPER_SYMBOL_PATTERN, "symbol must be a ticker such as AAPL"),
    side: z.enum(["buy", "sell"]),
    quantity: z.number().finite().positive(),
    type: z.enum(PAPER_ORDER_TYPES).default("market"),
    timeInForce: z
      .enum(["day", "gtc", "ioc", "fok", "opg", "cls"])
      .default("day"),
    limitPrice: z.number().finite().positive().optional(),
  })
  .refine((order) => order.type !== "limit" || order.limitPrice !== undefined, {
    message: "limitPrice is required for a limit order",
    path: ["limitPrice"],
  });

// ============================================================================
// GET - List Orders
// ============================================================================

export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    const searchParams = request.nextUrl.searchParams;
    const action = searchParams.get("action");

    const engine = getPaperTradingEngine();
    const account = await engine.getAccount(user.id);

    if (!account) {
      return NextResponse.json(
        { error: "No paper trading account found" },
        { status: 404 },
      );
    }

    // Return order blotter summary
    if (action === "blotter") {
      const blotter = await engine.getOrderBlotter(account.id);
      return NextResponse.json({ success: true, data: blotter });
    }

    // Build filter from query params
    const status = searchParams.get("status");
    const side = searchParams.get("side");
    const symbol = searchParams.get("symbol");

    const filter: Record<string, unknown> = {};
    if (status) filter.status = status;
    if (side) filter.side = side;
    if (symbol) filter.symbol = symbol;

    const orders = await engine.getOrders(
      account.id,
      Object.keys(filter).length > 0 ? filter : undefined,
    );

    return NextResponse.json({ success: true, data: orders });
  } catch (_error) {
    void _error;
    return NextResponse.json(
      { error: "Failed to fetch paper orders" },
      { status: 500 },
    );
  }
});

// ============================================================================
// POST - Place Order
// ============================================================================

export const POST = withAuth(async (request: NextRequest, user: AuthedUser) => {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = PaperOrderBody.safeParse(rawBody);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: `Invalid order: ${issue.path.join(".") || "body"}: ${issue.message}`,
        details: parsed.error.issues,
      },
      { status: 400 },
    );
  }
  const body = parsed.data;

  try {
    const engine = getPaperTradingEngine();
    const account = await engine.getAccount(user.id);

    if (!account) {
      return NextResponse.json(
        { error: "No paper trading account found. Create one first." },
        { status: 404 },
      );
    }

    const order = await engine.placeOrder(account.id, {
      symbol: body.symbol,
      side: body.side,
      type: body.type,
      quantity: body.quantity,
      timeInForce: body.timeInForce,
      limitPrice: body.limitPrice,
    });

    return NextResponse.json({ success: true, data: order }, { status: 201 });
  } catch (error) {
    return paperEngineErrorResponse(error, {
      unpriced:
        "Market prices are unavailable right now, so the order wasn't placed. Check the symbol, or try again in a few minutes.",
      failure: "Failed to place paper order",
    });
  }
});

// ============================================================================
// DELETE - Cancel Order
// ============================================================================

export const DELETE = withAuth(
  async (request: NextRequest, user: AuthedUser) => {
  try {
    const searchParams = request.nextUrl.searchParams;
    const orderId = searchParams.get("id");

    if (!orderId) {
      return NextResponse.json(
        { error: "Missing required parameter: id" },
        { status: 400 },
      );
    }

    const engine = getPaperTradingEngine();

    // Authorization: the order must belong to the caller's own paper account.
    // engine.cancelOrder() takes only an orderId, so ownership is verified
    // here against the account's order list before the cancel is issued.
    const account = await engine.getAccount(user.id);
    if (!account) {
      return NextResponse.json(
        { error: "No paper trading account found" },
        { status: 404 },
      );
    }

    const accountOrders = await engine.getOrders(account.id);
    const owned = accountOrders.some((o) => o.id === orderId);
    if (!owned) {
      return NextResponse.json(
        { error: "Order not found" },
        { status: 404 },
      );
    }

    const cancelled = await engine.cancelOrder(orderId);

    return NextResponse.json({ success: true, data: cancelled });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to cancel paper order";
    return NextResponse.json({ error: message }, { status: 400 });
  }
  },
);
