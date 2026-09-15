import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { getExpertSessionsService } from "@/lib/services/expert-sessions-service";
import {
  expertDirectoryResponseSchema,
  parseExpertDirectoryFilters,
  type ExpertDirectoryFilters,
} from "@/lib/experts/directory";

export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  let filters: ExpertDirectoryFilters;
  try {
    filters = parseExpertDirectoryFilters(new URL(request.url).searchParams);
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid directory filters" },
      { status: 400 },
    );
  }
  try {
    const experts = await getExpertSessionsService().getExperts(filters);
    const response = expertDirectoryResponseSchema.parse({
      success: true,
      data: { experts, total: experts.length },
    });
    return NextResponse.json(response, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Experts GET failed", {
      userId: user.id,
      route: "/api/experts",
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { success: false, error: "Failed to load experts" },
      { status: 500 },
    );
  }
});
