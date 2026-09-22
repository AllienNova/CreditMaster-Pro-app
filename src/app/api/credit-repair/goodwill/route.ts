/**
 * Goodwill Letter API Route
 *
 * GET /api/credit-repair/goodwill - Get all goodwill letters
 * POST /api/credit-repair/goodwill - Create new goodwill letter
 *
 * Features:
 * - Full CRUD operations
 * - Database integration
 * - Authentication required
 * - Input validation
 * - AI letter generation
 * - Error handling
 * - Audit logging
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import { negotiationService } from "@/lib/credit-repair";
import { db } from "@/lib/credit-repair/db";
import { auditLogger } from "@/lib/security/audit-logging";

/**
 * GET /api/credit-repair/goodwill
 * Get all goodwill letters for authenticated user
 */
export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    // 2. Parse query parameters
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const validStatuses = [
      "draft",
      "sent",
      "response_received",
      "approved",
      "denied",
    ] as const;
    let status: (typeof validStatuses)[number] | undefined;
    if (statusParam) {
      const normalized = statusParam === "rejected" ? "denied" : statusParam;
      if (!(validStatuses as readonly string[]).includes(normalized)) {
        return NextResponse.json(
          { error: "Invalid status", validStatuses },
          { status: 400 },
        );
      }
      status = normalized as (typeof validStatuses)[number];
    }
    const limit = Number.parseInt(searchParams.get("limit") || "50");
    const offset = Number.parseInt(searchParams.get("offset") || "0");

    // 3. Get goodwill letters from database
    const { letters, total } = await db.goodwill.getGoodwillLettersByUser(
      user.id,
      {
        status,
        limit,
        offset,
      },
    );

    // 4. Get statistics
    const stats = await db.goodwill.getGoodwillLetterStats(user.id);

    // 5. Audit log
    await auditLogger.logAIInteraction({
      userId: user.id,
      action: "get_goodwill_letters",
      input: { status, limit, offset },
      output: { count: letters.length },
      success: true,
    });

    // 6. Return response
    return NextResponse.json({
      success: true,
      data: {
        letters,
        stats,
        pagination: {
          limit,
          offset,
          total,
        },
      },
    });
  } catch (error) {
    // GoodwillAPI error: Error getting goodwill letters

    // Audit log error
    try {
      await auditLogger.logSecurityEvent({
        type: "api_error",
        message: `Failed to get goodwill letters: ${(error as Error).message}`,
        severity: "medium",
      });
    } catch {
      // GoodwillAPI error: Failed to log audit event
    }

    return NextResponse.json(
      { error: "Failed to get goodwill letters" },
      { status: 500 },
    );
  }
});

/**
 * POST /api/credit-repair/goodwill
 * Create new goodwill letter with AI generation
 */
export const POST = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    // 2. Parse and validate input
    const body = await request.json();
    const {
      accountId,
      creditorName,
      latePaymentDate,
      reason,
      accountNumber,
      letterContent: manualLetterContent,
      generateLetter = true,
    } = body;

    // Validate required fields
    if (!accountId || !creditorName || !latePaymentDate || !reason) {
      return NextResponse.json(
        {
          error: "Missing required fields",
          required: ["accountId", "creditorName", "latePaymentDate", "reason"],
        },
        { status: 400 },
      );
    }

    // 3. Generate letter if requested
    let letterContent: string | undefined = manualLetterContent;
    if (generateLetter) {
      const letterResult = await negotiationService.generateGoodwillLetter(
        accountId,
        creditorName,
        new Date(latePaymentDate),
        reason,
        { name: user.email, email: user.email },
        // The route has read this from the body all along and passed it to
        // createGoodwillLetter without ever giving it to the letter itself.
        accountNumber,
      );
      letterContent = letterResult.letter;
    }

    if (!letterContent) {
      return NextResponse.json(
        { error: "Letter content is required when generateLetter is false" },
        { status: 400 },
      );
    }

    // 4. Save goodwill letter to database
    const letter = await db.goodwill.createGoodwillLetter({
      userId: user.id,
      creditorName,
      accountNumber,
      latePaymentDate: new Date(latePaymentDate),
      reason,
      letterContent,
      status: "draft",
    });

    // 5. Audit log
    await auditLogger.logAIInteraction({
      userId: user.id,
      action: "create_goodwill_letter",
      input: { accountId, creditorName },
      output: { letterId: letter.id },
      success: true,
    });

    // 6. Return response
    return NextResponse.json(
      {
        success: true,
        data: letter,
      },
      { status: 201 },
    );
  } catch (error) {
    // GoodwillAPI error: Error creating goodwill letter

    // Audit log error
    try {
      await auditLogger.logSecurityEvent({
        type: "api_error",
        message: `Failed to create goodwill letter: ${(error as Error).message}`,
        severity: "high",
      });
    } catch {
      // GoodwillAPI error: Failed to log audit event
    }

    return NextResponse.json(
      { error: "Failed to create goodwill letter" },
      { status: 500 },
    );
  }
});
