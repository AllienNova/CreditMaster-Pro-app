/**
 * GET and POST /api/investments/comprehensive-analysis
 *
 * Withdrawn: its buy and sell signals were built on a fixed social post, fixed
 * insider trades, a fixed fear index and fixed earnings, the same for every
 * symbol.
 * Answers 501.
 */

import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/api-guard";

const unavailable = async () =>
  NextResponse.json(
    {
      success: false,
      error: "This stock analysis is not available. Nothing was analyzed.",
    },
    { status: 501 },
  );

export const GET = withAuth(unavailable);
export const POST = withAuth(unavailable);
