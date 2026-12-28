/**
 * GET and POST /api/investments/portfolio-analysis
 *
 * Withdrawn: it scored each holding with the same fixed inputs as
 * /api/investments/comprehensive-analysis.
 * Answers 501.
 */

import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/api-guard";

const unavailable = async () =>
  NextResponse.json(
    {
      success: false,
      error: "This portfolio analysis is not available. Nothing was analyzed.",
    },
    { status: 501 },
  );

export const GET = withAuth(unavailable);
export const POST = withAuth(unavailable);
