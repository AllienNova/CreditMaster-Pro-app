/**
 * Equal-share Comparison API
 *
 * How far each holding is from an equal share. A comparison, not advice: no
 * target risk level is taken and no trades are suggested.
 */

import { NextRequest, NextResponse } from "next/server";
import { PortfolioAnalytics } from "@/lib/investments/portfolio-analytics";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { z } from "zod";
import { rateLimit } from "@/lib/security/redis-rate-limiting";
import { analyticsErrorResponse } from "../error-response";

// Rate limiter: 100 requests per hour per user
const limiter = rateLimit({
  interval: 60 * 60 * 1000, // 1 hour
  uniqueTokenPerInterval: 500,
});

// Request validation schema
const RebalanceQuerySchema = z.object({
  portfolioId: z.string().uuid("Invalid portfolio ID format"),
});

/**
 * GET /api/investments/analytics/rebalance
 * Compare each holding with an equal share of the portfolio
 *
 * Query Parameters:
 * - portfolioId: string (UUID) - Portfolio ID (required)
 *
 * Returns:
 * - EqualWeightComparison: share, difference and dollar difference by holding
 */
export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    // Rate limiting
    try {
      await limiter.check(100, user.id); // 100 requests per hour
    } catch {
      return NextResponse.json(
        { error: "Rate limit exceeded. Maximum 100 requests per hour." },
        { status: 429 },
      );
    }

    // Parse and validate query parameters
    const searchParams = request.nextUrl.searchParams;
    const portfolioId = searchParams.get("portfolioId");

    // Validate parameters
    const validationResult = RebalanceQuerySchema.safeParse({
      portfolioId,
    });

    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: "Invalid request parameters",
          details: validationResult.error.issues,
        },
        { status: 400 },
      );
    }

    const { portfolioId: validPortfolioId } = validationResult.data;

    const portfolioAnalytics = new PortfolioAnalytics(user.id);
    const comparison =
      await portfolioAnalytics.compareToEqualWeights(validPortfolioId);

    return NextResponse.json({
      success: true,
      data: comparison,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return analyticsErrorResponse(error, "Failed to compare with equal shares");
  }
});
