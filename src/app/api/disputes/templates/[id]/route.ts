/**
 * One dispute letter template (ADR-0020).
 *
 * GET /api/disputes/templates/[id]
 *
 * Every user sees the same templates. It still requires authentication,
 * matching the collection, because the letters are product content rather
 * than a public resource.
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/api-guard";
import { getTemplateById } from "@/lib/prompts/dispute-templates";
import { toDisputeTemplateDTO } from "@/lib/disputes/template-dto";

/** Template ids are snake_case words, like "unauthorized_hard_inquiry". */
const TEMPLATE_ID = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;

export const GET = withAuth(async (request: NextRequest) => {
  // withAuth does not forward Next's route params; the id is the last segment.
  const id = request.nextUrl.pathname.split("/").filter(Boolean).pop() ?? "";

  // 400 for an id that cannot be one, 404 for one that names no template, so a
  // caller knows whether to fix the request or the id.
  if (!TEMPLATE_ID.test(id)) {
    return NextResponse.json({ success: false, error: "Invalid template id" }, { status: 400 });
  }
  const template = getTemplateById(id);
  if (!template) {
    return NextResponse.json({ success: false, error: `No template with id "${id}"` }, { status: 404 });
  }
  return NextResponse.json({ success: true, data: { template: toDisputeTemplateDTO(template) } });
});
