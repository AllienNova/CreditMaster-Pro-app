/**
 * The dispute letter templates (ADR-0020).
 *
 * GET /api/disputes/templates[?category=<id>]
 *
 * One catalogue, src/lib/prompts/dispute-templates.ts, the one template mode
 * fills. Until 2026-10-24 this route served a second catalogue with other ids,
 * so a template picked here could never be written, and its POST filled
 * `{{variables}}` in that copy with no frame at all; nothing called it.
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/api-guard";
import { ALL_DISPUTE_TEMPLATES, TEMPLATE_CATEGORIES } from "@/lib/prompts/dispute-templates";
import { toDisputeTemplateDTO } from "@/lib/disputes/template-dto";

export const GET = withAuth(async (request: NextRequest) => {
  // A category given empty is refused like any other that is not one.
  const category = new URL(request.url).searchParams.get("category");
  if (category !== null && !TEMPLATE_CATEGORIES.some((c) => c.id === category)) {
    return NextResponse.json(
      {
        success: false,
        error: `category must be one of ${TEMPLATE_CATEGORIES.map((c) => c.id).join(", ")}`,
      },
      { status: 400 },
    );
  }

  const templates = ALL_DISPUTE_TEMPLATES.map(toDisputeTemplateDTO).filter(
    (t) => category === null || t.category.id === category,
  );
  return NextResponse.json({
    success: true,
    data: {
      templates,
      categories: TEMPLATE_CATEGORIES.map(({ id, name, description }) => ({ id, name, description })),
    },
  });
});
