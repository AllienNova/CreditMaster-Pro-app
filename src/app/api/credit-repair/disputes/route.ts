/**
 * GET /api/credit-repair/disputes - the signed-in user's disputes, filtered by
 * status, bureau or strategy, with their statistics.
 *
 * Disputes and their letters are created through POST /api/disputes, the one
 * writer (ADR-0019). This route's POST wrote letters through a retired
 * whole-letter model call: free, signed with the email address, and sent the
 * full account number to the model. Its only client never reached it (slice 9d).
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import { db } from "@/lib/credit-repair/db";
import { auditLogger } from "@/lib/security/audit-logging";
import type {
  DisputeStrategy,
  DisputeStatus,
  Bureau,
} from "@/lib/credit-repair/db/types";

/**
 * GET /api/credit-repair/disputes
 * Get all disputes for authenticated user with optional filtering
 */
export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    // 2. Parse query parameters
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const bureauParam = searchParams.get("bureau");
    const strategyParam = searchParams.get("strategy");
    const status = statusParam ? (statusParam as DisputeStatus) : undefined;
    const bureau = bureauParam ? (bureauParam as Bureau) : undefined;
    const strategy = strategyParam
      ? (strategyParam as DisputeStrategy)
      : undefined;
    const limit = parseInt(searchParams.get("limit") || "50");
    const offset = parseInt(searchParams.get("offset") || "0");

    // 3. Get disputes from database
    let disputes;
    let total = 0;
    if (status) {
      disputes = await db.disputes.getDisputesByStatus(user.id, status, limit);
      total = disputes.length;
    } else if (bureau) {
      disputes = await db.disputes.getDisputesByBureau(user.id, bureau, limit);
      total = disputes.length;
    } else {
      const { disputes: userDisputes, total: userTotal } =
        await db.disputes.getDisputesByUser(user.id, {
          status,
          bureau,
          strategy,
          limit,
          offset,
        });
      disputes = userDisputes;
      total = userTotal;
    }

    // 4. Get statistics
    const stats = await db.disputes.getDisputeStats(user.id);

    // 5. Audit log
    await auditLogger.logAIInteraction({
      userId: user.id,
      action: "get_disputes",
      input: { status, bureau, strategy, limit, offset },
      output: { count: disputes.length },
      success: true,
    });

    // 6. Return response
    return NextResponse.json({
      success: true,
      data: {
        disputes,
        stats,
        pagination: {
          limit,
          offset,
          total,
        },
      },
    });
  } catch (error) {
    // DisputesAPI error: Error getting disputes

    // Audit log error
    try {
      await auditLogger.logSecurityEvent({
        type: "api_error",
        message: `Failed to get disputes: ${(error as Error).message}`,
        severity: "medium",
      });
    } catch {
      // DisputesAPI error: Failed to log audit event
    }

    return NextResponse.json(
      { error: "Failed to get disputes" },
      { status: 500 },
    );
  }
});
