/**
 * Credit analysis from a report typed or sent by the browser.
 *
 * The only screen that called this sent an empty report, and the model
 * answered with invented accounts and a promised score gain. Analysis has to
 * start from a stored bureau report, which nothing imports yet, so this
 * answers 501. The items on a stored report are listed by
 * /api/financial/disputes/ai-strategy.
 */

import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/api-guard";

const unavailable = async () =>
  NextResponse.json(
    {
      success: false,
      error: "Credit analysis is not available yet. Nothing was analyzed.",
    },
    { status: 501 },
  );

export const GET = withAuth(unavailable);
export const POST = withAuth(unavailable);
