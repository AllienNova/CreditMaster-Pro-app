/**
 * Orders API Route
 *
 * Handles order management operations:
 * - GET: Retrieve orders with filters
 * - POST: Create new order
 * - PUT: Update/modify order
 * - DELETE: Cancel order
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { supabaseAdmin } from "@/lib/supabase/server";
import {
  getOrderManager,
  type BrokerClient,
  type Order,
  type OrderFilter,
  type OrderRequest,
  type OrderStatus,
  type OrderUpdate,
} from "@/lib/trading/orders";
import {
  getPaperTradingEngine,
  type PaperAccount,
  type PaperTradingEngine,
} from "@/lib/trading/paper/PaperTradingEngine";
import { parseOrderInput } from "@/lib/trading/orders/order-input";
import { readPreTradeFacts } from "@/lib/trading/orders/pre-trade-facts";
import { runAllGates } from "@/lib/trading/compliance/gate-runner";
import { readTradingStop } from "@/lib/trading/risk/trading-stop";

/**
 * Cancels an order that has not been submitted. A submitted one is being
 * filled, and calling it cancelled would be untrue a moment later.
 */
async function cancelPending(order: Order): Promise<boolean> {
  if (order.status !== "pending") return false;
  return getOrderManager().cancelOrder(order.id, NO_BROKER);
}

/** Orders here never reached a broker, so cancelling one must not call one. */
const refuseBroker = async (): Promise<never> => {
  throw new Error("No broker is connected to this route");
};
const NO_BROKER: BrokerClient = {
  submitOrder: refuseBroker,
  cancelOrder: refuseBroker,
  getOrders: refuseBroker,
  getOrder: refuseBroker,
};

function noPaperAccount(): NextResponse {
  return NextResponse.json(
    {
      success: false,
      error: "No paper trading account found. Create one first.",
      code: "NO_PAPER_ACCOUNT",
    },
    { status: 404 },
  );
}

/**
 * Refuses while trading is stopped, then runs the compliance gates on figures the server read. Returns the refusal,
 * or null when the order may go on. The market-wide halt check stays skipped:
 * no index feed exists here, and the client's word for it is not one.
 */
async function checkCompliance(
  engine: PaperTradingEngine,
  account: PaperAccount,
  order: OrderRequest,
): Promise<NextResponse | null> {
  try {
    const stop = await readTradingStop(account.userId);
    if (stop) {
      return NextResponse.json(
        { success: false, error: stop.message, code: "TRADING_STOPPED" },
        { status: 403 },
      );
    }
    const facts = await readPreTradeFacts(engine, account, order);
    const { allPassed, blockedGates } = runAllGates({
      userId: account.userId,
      symbol: order.symbol,
      side: order.side,
      quantity: order.quantity,
      ...facts,
    });
    if (allPassed) return null;
    return NextResponse.json(
      {
        success: false,
        error: "Compliance gate blocked",
        blockedGates: blockedGates.map((g) => ({
          gate: g.gateId,
          name: g.gateName,
          reason: g.reason,
        })),
      },
      { status: 403 },
    );
  } catch (gateErr) {
    // Compliance gates MUST fail-closed: block the order if they error
    console.error("[ComplianceGate] Error running gates:", gateErr);
    return NextResponse.json(
      {
        success: false,
        error: "Compliance check unavailable — order blocked for safety",
      },
      { status: 503 },
    );
  }
}

/**
 * Fills a pending order in the caller's own paper account. The status changes
 * before the first await, so a second submit of the same order cannot fill it
 * twice.
 */
async function submitPaperOrder(
  userId: string,
  pending: Order,
): Promise<NextResponse> {
  if (pending.status !== "pending") {
    return NextResponse.json(
      {
        success: false,
        error: "This order was already submitted",
        code: "ORDER_NOT_PENDING",
      },
      { status: 409 },
    );
  }
  pending.status = "submitted";

  const engine = getPaperTradingEngine();
  const orderManager = getOrderManager();
  const account = await engine.getAccount(userId).catch((err: unknown) => {
    pending.status = "pending";
    throw err;
  });
  // Checked again here: the price, equity and day trades may have moved since
  // the order was created.
  const refusal = account
    ? await checkCompliance(engine, account, pending)
    : noPaperAccount();
  if (!account || refusal) {
    pending.status = "pending";
    return refusal ?? noPaperAccount();
  }

  let filled: Order;
  try {
    filled = await engine.placeOrder(account.id, {
      symbol: pending.symbol,
      side: pending.side,
      quantity: pending.quantity,
      type: pending.type,
      limitPrice: pending.limitPrice,
      stopPrice: pending.stopPrice,
      trailPercent: pending.trailPercent,
      trailAmount: pending.trailAmount,
      orderClass: pending.orderClass,
      stopLossLimitPrice: pending.stopLossLimitPrice,
      timeInForce: pending.timeInForce,
      extendedHours: pending.extendedHours,
      takeProfitPrice: pending.takeProfitPrice,
      stopLossPrice: pending.stopLossPrice,
      clientOrderId: pending.id,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Paper order failed";
    await recordOutcome(orderManager, {
      orderId: pending.id,
      status: "rejected",
      timestamp: new Date(),
      message,
    });
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }

  await recordOutcome(orderManager, {
    orderId: pending.id,
    status: filled.status,
    filledQty: filled.filledQty,
    filledAvgPrice: filled.filledAvgPrice,
    timestamp: new Date(),
  });
  return NextResponse.json({
    success: true,
    data: { order: filled, mode: "paper" },
  });
}

/**
 * The paper account already holds the result. Failing the request over this
 * second record would invite a retry of an order that filled.
 */
async function recordOutcome(
  orderManager: ReturnType<typeof getOrderManager>,
  update: OrderUpdate,
): Promise<void> {
  try {
    await orderManager.handleOrderUpdate(update);
  } catch (err) {
    console.error("[Orders] Could not record the order outcome:", err);
  }
}

// ============================================================================
// GET - Retrieve Orders
// ============================================================================

export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    const searchParams = request.nextUrl.searchParams;
    const action = searchParams.get("action");

    const orderManager = getOrderManager();

    // The in-memory order-manager singleton holds every user's orders; the
    // route is responsible for scoping every response to the caller. Orders
    // carry `userId` (set on create) — filter on it for all in-memory reads.
    const ownsOrder = (o: { userId: string }) => o.userId === user.id;

    // Handle specific actions
    if (action === "blotter") {
      const blotter = orderManager.getBlotter();
      const scoped = {
        ...blotter,
        openOrders: blotter.openOrders.filter(ownsOrder),
        filledOrders: blotter.filledOrders.filter(ownsOrder),
        cancelledOrders: blotter.cancelledOrders.filter(ownsOrder),
      };
      return NextResponse.json({ success: true, data: scoped });
    }

    if (action === "events") {
      const orderId = searchParams.get("orderId");
      // Only expose events for an order the caller owns.
      if (orderId) {
        const order = orderManager.getOrder(orderId);
        if (!order || !ownsOrder(order)) {
          return NextResponse.json({ error: "Order not found" }, { status: 404 });
        }
        const events = orderManager.getOrderEvents(orderId);
        return NextResponse.json({ success: true, data: events });
      }
      // No orderId: restrict events to the caller's own orders.
      const ownedOrderIds = new Set(
        orderManager.getOpenOrders().filter(ownsOrder).map((o) => o.id),
      );
      const events = orderManager
        .getOrderEvents()
        .filter((e) => ownedOrderIds.has(e.orderId));
      return NextResponse.json({ success: true, data: events });
    }

    // Build filter from query params. User scoping is NOT in here — it is the
    // required first argument to getOrders() below, taken from the authenticated
    // caller and never from client input.
    const filter: OrderFilter = {};

    const status = searchParams.get("status");
    if (status) {
      filter.status = status.split(",") as OrderStatus[];
    }

    const side = searchParams.get("side");
    if (side === "buy" || side === "sell") {
      filter.side = side;
    }

    const symbol = searchParams.get("symbol");
    if (symbol) {
      filter.symbol = symbol;
    }

    const startDate = searchParams.get("startDate");
    if (startDate) {
      filter.startDate = new Date(startDate);
    }

    const endDate = searchParams.get("endDate");
    if (endDate) {
      filter.endDate = new Date(endDate);
    }

    const strategyId = searchParams.get("strategyId");
    if (strategyId) {
      filter.strategyId = strategyId;
    }

    const limit = searchParams.get("limit");
    if (limit) {
      filter.limit = parseInt(limit, 10);
    }

    const offset = searchParams.get("offset");
    if (offset) {
      filter.offset = parseInt(offset, 10);
    }

    // Get single order by ID — only if it belongs to the caller.
    const orderId = searchParams.get("id");
    if (orderId) {
      const order = orderManager.getOrder(orderId);
      if (!order || !ownsOrder(order)) {
        return NextResponse.json({ error: "Order not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true, data: order });
    }

    // Get filtered orders — getOrders() is user-scoped via its required first
    // argument; getOpenOrders() is in-memory and is filtered to the caller here.
    const orders = await orderManager.getOrders(user.id, filter);
    const openOrders = orderManager.getOpenOrders().filter(ownsOrder);

    return NextResponse.json({
      success: true,
      data: {
        orders,
        openOrders,
        totalOpen: openOrders.length,
      },
    });
  } catch (_error) {
    // OrdersAPI error: Orders GET error
    void _error;
    return NextResponse.json(
      { error: "Failed to retrieve orders" },
      { status: 500 },
    );
  }
});

// ============================================================================
// POST - Create Order
// ============================================================================

export const POST = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    const body = await request.json();
    const { action } = body;

    const orderManager = getOrderManager();

    // Handle different actions
    switch (action) {
      case "create": {
        const input = parseOrderInput(body);
        if (!input.success) {
          return NextResponse.json(
            { success: false, validation: input.validation },
            { status: 400 },
          );
        }
        const orderRequest = input.order;

        // The account is always the caller's own. A client-supplied accountId
        // reached a service-role write, so it could name anyone's account.
        const engine = getPaperTradingEngine();
        const account = await engine.getAccount(user.id);
        if (!account) return noPaperAccount();

        const blocked = await checkCompliance(engine, account, orderRequest);
        if (blocked) return blocked;

        // No credit charge per order (R-TRD-06, TR-02): pay per trade is
        // transaction-based compensation, which needs broker-dealer registration.

        const { order, validation } = await orderManager.createOrder(
          orderRequest,
          user.id,
          account.id,
        );

        if (!order) {
          return NextResponse.json(
            {
              success: false,
              validation,
            },
            { status: 400 },
          );
        }

        return NextResponse.json({
          success: true,
          data: { order, validation },
        });
      }

      case "submit": {
        const { orderId } = body;
        if (!orderId) {
          return NextResponse.json(
            { error: "orderId required" },
            { status: 400 },
          );
        }

        // Only the caller's own order: the in-memory manager holds every
        // user's orders, so an unowned id answers as if it did not exist.
        const pendingOrder = orderManager.getOrder(orderId);
        if (!pendingOrder || pendingOrder.userId !== user.id) {
          return NextResponse.json(
            { error: "Order not found" },
            { status: 404 },
          );
        }

        // Determine paper vs live from the user's broker connection row
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: brokerConn } = await (supabaseAdmin as any)
          .from("broker_connections")
          .select("broker, paper_trading")
          .eq("user_id", user.id)
          .eq("status", "active")
          .order("updated_at", { ascending: false })
          .limit(1)
          .single();

        const isPaper = brokerConn ? Boolean(brokerConn.paper_trading) : true;

        if (isPaper) {
          return await submitPaperOrder(user.id, pendingOrder);
        }

        // Live orders need the user's own broker account (ADR-0026, ADR-0034).
        // This route holds no broker code: a live submit is refused whatever
        // trading_live_orders says, and Fynvita's own broker keys are never
        // used for a user's order (R-TRD-02, G-005).
        return NextResponse.json(
          {
            success: false,
            error: "Live orders need your own brokerage account, which is not available yet.",
            code: "LIVE_ORDERS_UNAVAILABLE",
          },
          { status: 403 },
        );
      }

      case "validate": {
        const input = parseOrderInput(body);
        if (!input.success) {
          return NextResponse.json({ success: true, data: input.validation });
        }

        const validation = await orderManager.validateOrder(
          input.order,
          user.id,
        );

        return NextResponse.json({
          success: true,
          data: validation,
        });
      }

      default:
        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
  } catch (_error) {
    // OrdersAPI error: Orders POST error
    void _error;
    return NextResponse.json(
      { error: "Failed to process order request" },
      { status: 500 },
    );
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
    const cancelAll = searchParams.get("all") === "true";

    const orderManager = getOrderManager();
    const ownsOrder = (o: { userId: string }) => o.userId === user.id;

    if (cancelAll) {
      // "Cancel all" is scoped to the caller's own open orders only.
      const openOrders = orderManager.getOpenOrders().filter(ownsOrder);
      const results = await Promise.allSettled(
        openOrders.map(cancelPending),
      );
      const orderCount = results.filter(
        (r) => r.status === "fulfilled" && r.value,
      ).length;
      const failedCount = openOrders.length - orderCount;
      return NextResponse.json(
        {
          success: failedCount === 0,
          data: { message: `Cancelled ${orderCount} orders`, orderCount },
          ...(failedCount > 0 && {
            error: `${failedCount} orders could not be cancelled`,
          }),
        },
        { status: failedCount === 0 ? 200 : 409 },
      );
    }

    if (!orderId) {
      return NextResponse.json({ error: "Order ID required" }, { status: 400 });
    }

    const order = orderManager.getOrder(orderId);
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // Authorization: a user may only cancel their own order.
    if (!ownsOrder(order)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!(await cancelPending(order))) {
      return NextResponse.json(
        { success: false, error: "This order can no longer be cancelled" },
        { status: 409 },
      );
    }
    return NextResponse.json({
      success: true,
      data: { message: "Order cancelled", orderId },
    });
  } catch (_error) {
    // OrdersAPI error: Orders DELETE error
    void _error;
    return NextResponse.json(
      { error: "Failed to cancel order" },
      { status: 500 },
    );
  }
  },
);
