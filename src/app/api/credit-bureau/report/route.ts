/**
 * Credit Bureau Report API
 *
 * GET  /api/credit-bureau/report  - pull from one bureau (?bureau=) or all three
 * POST /api/credit-bureau/report  - pull from one bureau; with
 *      `writtenInstruction: true` the user's instruction for this pull is
 *      recorded first (FCRA 604(a)(2))
 *
 * R-CR-01: 404 while credit_bureau_pull is off; 403 when no written
 * instruction covers the pull. The bureau is never contacted in either case.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withPermission } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import { isFlagEnabledFailClosed } from "@/lib/flags";
import { CreditBureauService } from "@/lib/credit-bureau/credit-bureau-service";
import { recordPullInstruction } from "@/lib/credit-bureau/pull-consent";
import type { BureauRefusal } from "@/lib/credit-bureau/types";

const BUREAU = z.enum(["experian", "equifax", "transunion"]);
const REPORT_TYPE = z.enum(["full", "monitoring", "score_only"]);

const QUERY = z.object({ bureau: BUREAU.optional(), type: REPORT_TYPE.default("full") });
const BODY = z.object({
  bureau: BUREAU,
  reportType: REPORT_TYPE.default("full"),
  writtenInstruction: z.literal(true).optional(),
});

const REFUSAL_STATUS: Record<BureauRefusal, number> = {
  pulls_disabled: 404,
  submissions_disabled: 404,
  consent_required: 403,
};

function refusalResponse(refusal: BureauRefusal, error: string | undefined) {
  return NextResponse.json({ success: false, code: refusal, error }, { status: REFUSAL_STATUS[refusal] });
}

const pullsOff = () => refusalResponse("pulls_disabled", "Credit report pulls are turned off.");

function failure(error: unknown, fallback: string) {
  return NextResponse.json(
    { success: false, error: error instanceof Error ? error.message : fallback },
    { status: 500 },
  );
}

export const GET = withPermission("credit:read", async (request: NextRequest, user: AuthedUser) => {
  try {
    const { searchParams } = new URL(request.url);
    const query = QUERY.safeParse({
      bureau: searchParams.get("bureau") ?? undefined,
      type: searchParams.get("type") ?? undefined,
    });
    if (!query.success) return NextResponse.json({ error: "Invalid bureau or report type" }, { status: 400 });
    if (!(await isFlagEnabledFailClosed("credit_bureau_pull"))) return pullsOff();

    if (query.data.bureau) {
      const result = await CreditBureauService.getCreditReport(user.id, query.data.bureau, query.data.type);
      if (result.refusal) return refusalResponse(result.refusal, result.error);
      return NextResponse.json({ success: true, data: result });
    }

    const results = await CreditBureauService.getAllCreditReports(user.id);
    const responses = Object.values(results).filter((r) => r !== undefined);
    const refusals = new Set(responses.map((r) => r.refusal));
    const [only] = [...refusals];
    if (responses.length > 0 && refusals.size === 1 && only) {
      return refusalResponse(only, responses[0].error);
    }
    return NextResponse.json({ success: true, data: results });
  } catch (error) {
    return failure(error, "Failed to retrieve credit report");
  }
});

export const POST = withPermission("credit:read", async (request: NextRequest, user: AuthedUser) => {
  try {
    const body = BODY.safeParse(await request.json().catch(() => null));
    if (!body.success) return NextResponse.json({ error: "Bureau is required" }, { status: 400 });
    if (!(await isFlagEnabledFailClosed("credit_bureau_pull"))) return pullsOff();

    const { bureau, reportType, writtenInstruction } = body.data;
    if (writtenInstruction) {
      await recordPullInstruction({
        userId: user.id,
        bureau,
        reportType,
        userAgent: request.headers.get("user-agent"),
      });
    }

    const result = await CreditBureauService.getCreditReport(user.id, bureau, reportType);
    if (result.refusal) return refusalResponse(result.refusal, result.error);
    return NextResponse.json({ success: result.success, data: result });
  } catch (error) {
    return failure(error, "Failed to request credit report");
  }
});
