/**
 * Portfolio Concentration API
 *
 * How much of a portfolio sits in its largest holdings and in each sector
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
const DiversificationQuerySchema = z.object({
  portfolioId: z.string().uuid("Invalid portfolio ID format"),
});

/**
 * GET /api/investments/analytics/diversification
 * Holding and sector concentration for a portfolio
 *
 * Query Parameters:
 * - portfolioId: string (UUID) - Portfolio ID (required)
 *
 * Returns:
 * - ConcentrationReport: largest, top-5 and top-10 shares, and value by sector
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
    const validationResult = DiversificationQuerySchema.safeParse({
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
    const concentration =
      await portfolioAnalytics.getConcentration(validPortfolioId);

    return NextResponse.json({
      success: true,
      data: concentration,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return analyticsErrorResponse(error, "Failed to calculate concentration");
  }
});
