/**
 * GET /api/ai/gemini/status: which AI tools this user can use right now, so
 * screens offer only those.
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { geminiAvailability } from "@/lib/ai/gemini-access";

export const GET = withAuth(async (_request: NextRequest, user: AuthedUser) =>
  NextResponse.json({ success: true, data: await geminiAvailability(user.id) }),
);
