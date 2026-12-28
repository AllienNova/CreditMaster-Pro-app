/**
 * How the five analytics routes answer a failure. Too few holdings and missing
 * prices describe the account, not the server, so they are 422 with a reason
 * the screens can explain. Everything else unknown is a 500 without details.
 */

import { NextResponse } from "next/server";
import {
  InsufficientHoldingsError,
  InsufficientPriceDataError,
} from "@/lib/investments/portfolio-analytics-errors";

export function analyticsErrorResponse(
  error: unknown,
  failureMessage: string,
): NextResponse {
  if (error instanceof InsufficientHoldingsError) {
    return NextResponse.json(
      {
        error: error.message,
        reason: "insufficient_holdings",
        required: error.required,
        actual: error.actual,
      },
      { status: 422 },
    );
  }
  if (error instanceof InsufficientPriceDataError) {
    return NextResponse.json(
      { error: error.message, reason: "insufficient_prices" },
      { status: 422 },
    );
  }
  if (
    error instanceof Error &&
    (error.message.includes("not found") ||
      error.message.includes("no holdings"))
  ) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }

  console.error(`${failureMessage}:`, error);
  return NextResponse.json({ error: failureMessage }, { status: 500 });
}
