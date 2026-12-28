/**
 * GET /api/credit-builder/recommendations — general steps for building credit.
 *
 * The same list for every member. It used to be chosen from a credit-builder
 * score that read columns `credit_scores` does not have, so everyone had the
 * same score, and each step carried an invented point gain.
 */

import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/api-guard";
import { GENERAL_CREDIT_STEPS } from "@/lib/credit-builder/general-steps";

export const GET = withAuth(async () =>
  NextResponse.json({ success: true, recommendations: GENERAL_CREDIT_STEPS }),
);
