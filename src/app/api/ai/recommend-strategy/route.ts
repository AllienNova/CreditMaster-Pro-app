/**
 * Student loan strategies: not available.
 *
 * The engine behind this route gave every loan the same answer: the same
 * strategy, a 70 to 75% chance of success and a 90 day timeline, whatever the
 * loan was.
 */

import { NextResponse } from "next/server";
import { withPermission } from "@/lib/auth/api-guard";

const notAvailable = async () =>
  NextResponse.json(
    {
      success: false,
      error: "Student loan strategies are not available yet. Nothing was analyzed.",
    },
    { status: 501 },
  );

export const GET = withPermission("ai:strategy_recommendation", notAvailable);
export const POST = withPermission("ai:strategy_recommendation", notAvailable);
