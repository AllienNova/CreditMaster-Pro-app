/**
 * /api/financial/health-score/v2
 *
 * Retired: the calculator behind this route gave points for missing data,
 * scored insurance the app knows nothing about, and reported a percentile that
 * was the score itself. No screen called it. The score people see comes from
 * vitality-score-service.ts through /api/financial/ai-insights.
 */

import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/api-guard";

const MESSAGE =
  "This score is no longer calculated here. Use /api/financial/ai-insights.";

const retired = async () =>
  NextResponse.json({ success: false, error: MESSAGE }, { status: 501 });

export const GET = withAuth(retired);
export const POST = withAuth(retired);
