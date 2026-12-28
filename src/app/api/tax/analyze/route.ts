/**
 * Tax Analysis API Route
 *
 * POST /api/tax/analyze
 * Works out this year's tax estimate and ways to lower it.
 *
 * Figures in the body are used as typed; the stored profile is read only when
 * the body has none. The two are never mixed, so the answer always belongs to
 * one set of figures, and `basedOn` says which.
 *
 * SECURITY:
 * - Requires authentication
 * - Rate limited
 * - All actions logged for audit
 * - No PII in logs
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { taxOptimizationEngine } from "@/lib/tax";
import {
  fetchTaxProfile,
  ACCOUNT_LEVEL_DATA_AVAILABLE,
} from "@/lib/tax/tax-profile-repository";
import {
  describeContributionOverLimit,
  hasEnteredFigures,
  parseEnteredFigures,
  profileFromEnteredFigures,
} from "@/lib/tax/entered-figures";
import { STATE_TAX_TABLE_YEAR } from "@/lib/tax/types/tax-jurisdiction.types";
import type { TaxProfile } from "@/lib/tax/types/tax-profile.types";
import { taxFigureErrorResponse } from "@/lib/tax/tax-error-response";

// Rate limiting (simple in-memory for demo; use Redis in production)
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
const RATE_LIMIT = 10; // requests per minute
const RATE_WINDOW = 60 * 1000; // 1 minute

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const userLimit = rateLimitMap.get(userId);

  if (!userLimit || now > userLimit.resetTime) {
    rateLimitMap.set(userId, { count: 1, resetTime: now + RATE_WINDOW });
    return true;
  }

  if (userLimit.count >= RATE_LIMIT) {
    return false;
  }

  userLimit.count++;
  return true;
}

function badRequest(message: string) {
  return NextResponse.json(
    { error: "Invalid request", message },
    { status: 400 },
  );
}

export const POST = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    if (!checkRateLimit(user.id)) {
      return NextResponse.json(
        {
          error: "Rate limited",
          message: "Too many requests. Please try again later.",
        },
        { status: 429 },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return badRequest("Request body must be JSON");
    }
    const requestedYear = (body as { taxYear?: unknown } | null)?.taxYear;
    const taxYear = requestedYear ?? new Date().getFullYear();
    if (typeof taxYear !== "number" || !Number.isInteger(taxYear)) {
      return badRequest("taxYear must be a four-digit year");
    }

    let profile: TaxProfile | null;
    const entered = hasEnteredFigures(body);
    if (entered) {
      const parsed = parseEnteredFigures(body);
      if (!parsed.ok) return badRequest(parsed.error);
      profile = profileFromEnteredFigures(user.id, taxYear, parsed.figures);
      const overLimit = describeContributionOverLimit(profile);
      if (overLimit) return badRequest(overLimit);
    } else {
      profile = await fetchTaxProfile(user.id, taxYear);
    }

    if (!profile) {
      return NextResponse.json(
        {
          error: "No tax profile",
          message: "Enter your income, filing status and state first.",
        },
        { status: 409 },
      );
    }

    // Run tax optimization analysis
    const result = await taxOptimizationEngine.analyzeAndRecommend(
      user.id,
      profile,
    );

    // Return results with disclaimers
    return NextResponse.json({
      success: true,
      data: {
        ...result,
        basedOn: entered ? "entered" : "stored",
        stateTaxTableYear: STATE_TAX_TABLE_YEAR,
      },
      disclaimers: taxOptimizationEngine.getDisclaimers(),
      metadata: {
        taxYear,
        analyzedAt: new Date().toISOString(),
        profileComplete: profile.accounts.length > 0,
        accountLevelDataAvailable: ACCOUNT_LEVEL_DATA_AVAILABLE,
      },
    });
  } catch (error) {
    const figureError = taxFigureErrorResponse(error);
    if (figureError) return figureError;
    console.error("Tax analysis error:", error);
    return NextResponse.json(
      {
        error: "Analysis failed",
        message: "Unable to complete tax analysis. Please try again.",
      },
      { status: 500 },
    );
  }
});
