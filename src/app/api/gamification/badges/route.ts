/**
 * Gamification Badges API
 * GET /api/gamification/badges - Get user's badges
 *
 * There is no POST: the engine awards badges for what a user did. A route that
 * took a badge code let anyone give themselves any badge and its XP.
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { getGamificationEngine } from "@/lib/gamification";
import type { BadgesResponse, BadgeCategory } from "@/lib/gamification";

export const GET = withAuth(
  async (_request: NextRequest, user: AuthedUser) => {
  try {
    const engine = getGamificationEngine();
    const { earned, inProgress, locked } = await engine.getUserBadges(user.id);

    // Calculate stats by category
    const byCategory: Record<BadgeCategory, number> = {
      savings: 0,
      debt: 0,
      budget: 0,
      credit: 0,
      investing: 0,
      trading: 0,
      streak: 0,
      community: 0,
      special: 0,
      tax: 0,
    };

    for (const { badge } of earned) {
      byCategory[badge.category]++;
    }

    const response: BadgesResponse = {
      earned,
      inProgress,
      locked,
      stats: {
        totalEarned: earned.length,
        totalAvailable: earned.length + inProgress.length + locked.length,
        byCategory,
      },
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error("Error fetching badges:", error);
    return NextResponse.json(
      { error: "Failed to fetch badges" },
      { status: 500 },
    );
  }
},
);
