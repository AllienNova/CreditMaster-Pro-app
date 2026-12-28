/**
 * POST /api/gamification/events: retired.
 *
 * It paid XP and badges for whatever event the caller named, so anyone signed
 * in could claim "saved $10,000". Achievements have to come from server code
 * that saw them happen (`GamificationEngine.processGameEvent`).
 */

import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/api-guard";

export const POST = withAuth(async () =>
  NextResponse.json(
    { error: "Achievements cannot be reported from the app." },
    { status: 501 },
  ),
);
