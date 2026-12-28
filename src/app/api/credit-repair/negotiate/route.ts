/**
 * Pay-for-Delete Negotiation API Route
 *
 * GET /api/credit-repair/negotiate - Get all negotiations
 * POST /api/credit-repair/negotiate - Create new negotiation
 *
 * Features:
 * - Full CRUD operations
 * - Database integration
 * - Authentication required
 * - Input validation
 * - AI script generation
 * - Error handling
 * - Audit logging
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import { z } from "zod";
import { negotiationService } from "@/lib/credit-repair";
import {
  loadMailingIdentity,
  type MailingIdentityField,
} from "@/lib/credit-repair/mailing-identity";
import {
  composeNegotiationScripts,
  type NegotiationScripts,
} from "@/lib/credit-repair/negotiation-scripts";
import { isLetterDate, todayInUtc } from "@/lib/letters/letter-parts";
import { db } from "@/lib/credit-repair/db";
import { auditLogger } from "@/lib/security/audit-logging";

const DEFAULT_OFFER_PERCENT = 40;
const MAX_BALANCE = 10_000_000;

const shortText = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(120, `${label} must be at most 120 characters`);

const balance = (label: string) =>
  z
    .number({ error: `${label} must be a number` })
    .positive(`${label} must be more than 0`)
    .max(MAX_BALANCE, `${label} is too large`);

const negotiationRequest = z.object({
  collectionId: shortText("The account or reference number"),
  collectionAgency: shortText("The collection agency"),
  originalCreditor: z.string().trim().max(120).optional(),
  accountNumber: z.string().trim().max(120).optional(),
  originalBalance: balance("The original balance").optional(),
  currentBalance: balance("The current balance"),
  targetSettlement: z
    .number({ error: "The offer must be a percentage" })
    .int("The offer must be a whole percentage")
    .min(1, "The offer must be at least 1%")
    .max(100, "The offer cannot be more than 100%")
    .default(DEFAULT_OFFER_PERCENT),
  /** The letters claim hardship only when the user confirms it. */
  financialHardship: z.boolean().default(false),
  generateScript: z.boolean().default(true),
  letterDate: z.string().optional(),
  notes: z.string().max(2000).optional(),
});

const PROFILE_FIELD_NAMES: Record<MailingIdentityField, string> = {
  full_name: "full name",
  address: "mailing address",
};

function badRequest(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

/** The scripts used to be signed with the account's email address. */
function profileIncomplete(missing: MailingIdentityField[]) {
  const names = missing.map((field) => PROFILE_FIELD_NAMES[field]).join(" and ");
  return NextResponse.json(
    {
      error: `The scripts are signed with your full name and carry your address. Add your ${names} in Settings → Profile.`,
      reason: "profile_incomplete",
      missing,
    },
    { status: 422 },
  );
}

/**
 * GET /api/credit-repair/negotiate
 * Get all negotiations for authenticated user
 */
export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    // 2. Parse query parameters
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const statusMap: Record<
      string,
      "pending" | "negotiating" | "agreed" | "paid" | "completed" | "failed"
    > = {
      pending: "pending",
      draft: "pending",
      sent: "pending",
      negotiating: "negotiating",
      accepted: "agreed",
      agreed: "agreed",
      paid: "paid",
      completed: "completed",
      failed: "failed",
      rejected: "failed",
    };
    let statusFilter:
      | "pending"
      | "negotiating"
      | "agreed"
      | "paid"
      | "completed"
      | "failed"
      | undefined;
    if (statusParam) {
      statusFilter = statusMap[statusParam];
      if (!statusFilter) {
        return NextResponse.json(
          { error: "Invalid status", validStatuses: Object.keys(statusMap) },
          { status: 400 },
        );
      }
    }
    const limit = Number.parseInt(searchParams.get("limit") || "50");
    const offset = Number.parseInt(searchParams.get("offset") || "0");

    // 3. Get negotiations from database
    const { negotiations, total } = await db.negotiations.getNegotiationsByUser(
      user.id,
      {
        status: statusFilter,
        limit,
        offset,
      },
    );

    // 4. Get statistics
    const stats = await db.negotiations.getNegotiationStats(user.id);

    // 5. Audit log
    await auditLogger.logAIInteraction({
      userId: user.id,
      action: "get_negotiations",
      input: { status: statusParam, limit, offset },
      output: { count: negotiations.length },
      success: true,
    });

    // 6. Return response
    return NextResponse.json({
      success: true,
      data: {
        negotiations,
        stats,
        pagination: {
          limit,
          offset,
          total,
        },
      },
    });
  } catch (error) {
    // NegotiateAPI error: Error getting negotiations

    // Audit log error
    try {
      await auditLogger.logSecurityEvent({
        type: "api_error",
        message: `Failed to get negotiations: ${(error as Error).message}`,
        severity: "medium",
      });
    } catch {
      // NegotiateAPI error: Failed to log audit event
    }

    return NextResponse.json(
      { error: "Failed to get negotiations" },
      { status: 500 },
    );
  }
});

/**
 * POST /api/credit-repair/negotiate
 * Save a negotiation, with a call script, an email and a letter
 */
export const POST = withAuth(async (request: NextRequest, user: AuthedUser) => {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return badRequest("Request body must be JSON");
  }
  const parsed = negotiationRequest.safeParse(json);
  if (!parsed.success) return badRequest(parsed.error.issues[0].message);
  const {
    collectionId,
    collectionAgency,
    originalCreditor,
    accountNumber,
    originalBalance,
    currentBalance,
    targetSettlement: settlementPercentage,
    financialHardship,
    generateScript,
    notes,
  } = parsed.data;

  // The client sends its own calendar day, as for the goodwill letter.
  const now = new Date();
  const letterDate = parsed.data.letterDate ?? todayInUtc(now);
  if (!isLetterDate(letterDate, now)) {
    return badRequest(
      "letterDate must be today's date where you are, as YYYY-MM-DD",
    );
  }

  try {
    const settlement = negotiationService.calculateSettlement(
      currentBalance,
      settlementPercentage,
    );
    let scripts: NegotiationScripts | undefined;
    if (generateScript) {
      const profile = await loadMailingIdentity(user.id);
      if (!profile.complete) return profileIncomplete(profile.missing);
      scripts = composeNegotiationScripts({
        sender: profile.identity,
        email: user.email,
        reference: collectionId,
        agency: collectionAgency,
        originalCreditor,
        currentBalance,
        offerAmount: settlement.settlementAmount,
        offerPercentage: settlementPercentage,
        financialHardship,
        letterDate,
      });
    }

    // 4. Save negotiation to database
    const negotiation = await db.negotiations.createNegotiation({
      userId: user.id,
      collectionAgency,
      originalCreditor,
      accountNumber,
      originalBalance: originalBalance ?? currentBalance,
      currentBalance,
      settlementPercentage,
      settlementAmount: settlement.settlementAmount,
      scripts: scripts && { ...scripts },
      status: "pending",
      notes,
    });

    // 5. Audit log
    await auditLogger.logAIInteraction({
      userId: user.id,
      action: "create_negotiation",
      input: { collectionId, collectionAgency },
      output: { negotiationId: negotiation.id },
      success: true,
    });

    // 6. Return response
    return NextResponse.json(
      {
        success: true,
        data: {
          negotiation,
          settlement,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    // NegotiateAPI error: Error creating negotiation

    // Audit log error
    try {
      await auditLogger.logSecurityEvent({
        type: "api_error",
        message: `Failed to create negotiation: ${(error as Error).message}`,
        severity: "high",
      });
    } catch {
      // NegotiateAPI error: Failed to log audit event
    }

    return NextResponse.json(
      { error: "Failed to create negotiation" },
      { status: 500 },
    );
  }
});
