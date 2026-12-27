import { NextResponse } from "next/server";
import { MarketDataAPIError } from "@/lib/investments/types/market-data.types";

/**
 * How a paper-trading route answers an engine failure, so a client can tell
 * a refusal from an outage from a fault:
 *
 * - no market price (MarketDataAPIError): 503 with `unpriced`. The engine
 *   prices an order before writing anything, so nothing happened, and trying
 *   later can work;
 * - an order the engine refused ("Order validation failed: ..."): 400 with
 *   the engine's reason;
 * - anything else: 500 with `failure` only. The internal message is logged,
 *   not returned, and the client cannot assume nothing was written.
 */
export function paperEngineErrorResponse(
  error: unknown,
  messages: { unpriced: string; failure: string },
): NextResponse {
  if (error instanceof MarketDataAPIError) {
    return NextResponse.json(
      { error: messages.unpriced, code: "MARKET_DATA_UNAVAILABLE" },
      { status: 503 },
    );
  }
  const message = error instanceof Error ? error.message : "";
  if (message.startsWith("Order validation failed")) {
    return NextResponse.json({ error: message }, { status: 400 });
  }
  console.error(`${messages.failure}:`, error);
  return NextResponse.json({ error: messages.failure }, { status: 500 });
}
