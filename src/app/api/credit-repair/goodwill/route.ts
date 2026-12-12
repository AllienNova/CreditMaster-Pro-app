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
import { z } from "zod";
import { withAuth } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import { negotiationService } from "@/lib/credit-repair";
import { db } from "@/lib/credit-repair/db";
import {
  CUSTOMER_FOR_VALUES,
  OTHER_LATE_PAYMENTS_VALUES,
} from "@/lib/credit-repair/goodwill-letter";
import {
  findIdentifyingText,
  isCalendarDate,
  isLetterDate,
  lastFourDigits,
  todayInUtc,
} from "@/lib/letters/letter-parts";
import {
  loadMailingIdentity,
  type MailingIdentityField,
} from "@/lib/credit-repair/mailing-identity";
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

const required = (field: string) => `${field} is required`;

const goodwillLetterRequest = z.object({
  creditorName: z
    .string({ error: required("creditorName") })
    .trim()
    .min(1, required("creditorName"))
    .max(120, "creditorName must be at most 120 characters"),
  latePaymentDate: z
    .string({ error: required("latePaymentDate") })
    .refine(isCalendarDate, {
      error: "latePaymentDate must be a date as YYYY-MM-DD",
    }),
  reason: z
    .string({ error: required("reason") })
    .trim()
    .min(1, required("reason"))
    .max(500, "reason must be at most 500 characters"),
  accountNumber: z.string({ error: "accountNumber must be text" }).optional(),
  circumstances: z
    .string({ error: "circumstances must be text" })
    .trim()
    .max(1000, "circumstances must be at most 1000 characters")
    .optional(),
  customerFor: z
    .enum(CUSTOMER_FOR_VALUES, {
      error: `customerFor must be one of ${CUSTOMER_FOR_VALUES.join(", ")}`,
    })
    .optional(),
  otherLatePayments: z
    .enum(OTHER_LATE_PAYMENTS_VALUES, {
      error: `otherLatePayments must be one of ${OTHER_LATE_PAYMENTS_VALUES.join(", ")}`,
    })
    .optional(),
  letterDate: z
    .string({ error: "letterDate must be a date as YYYY-MM-DD" })
    .optional(),
  generateLetter: z
    .boolean({ error: "generateLetter must be true or false" })
    .default(true),
  letterContent: z.string({ error: "letterContent must be text" }).optional(),
});

const ACCOUNT_DIGITS = "Enter the last four digits of the account number";

const PROFILE_FIELD_NAMES: Record<MailingIdentityField, string> = {
  full_name: "full name",
  address: "mailing address",
};

function badRequest(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

/**
 * A letter is not written without the name it is signed with and the address
 * it is sent from. The route used to sign it with the user's email address.
 */
function profileIncomplete(missing: MailingIdentityField[]) {
  const names = missing.map((field) => PROFILE_FIELD_NAMES[field]).join(" and ");
  return NextResponse.json(
    {
      error: `A goodwill letter is signed with your full name and carries your address as its return address. Add your ${names} in Settings → Profile.`,
      reason: "profile_incomplete",
      missing,
    },
    { status: 422 },
  );
}

/**
 * POST /api/credit-repair/goodwill
 * Create a goodwill letter: written from the user's answers and signed from
 * their profile, or supplied whole when `generateLetter` is false.
 */
export const POST = withAuth(async (request: NextRequest, user: AuthedUser) => {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return badRequest("Request body must be JSON");
  }

  const parsed = goodwillLetterRequest.safeParse(json);
  if (!parsed.success) {
    return badRequest(parsed.error.issues[0].message);
  }
  const input = parsed.data;

  // The client sends its own calendar day; a server in UTC would otherwise
  // date an evening letter in the Americas tomorrow.
  const now = new Date();
  const letterDate = input.letterDate ?? todayInUtc(now);
  if (!isLetterDate(letterDate, now)) {
    return badRequest(
      "letterDate must be today's date where you are, as YYYY-MM-DD",
    );
  }
  if (input.latePaymentDate > letterDate) {
    return badRequest("latePaymentDate cannot be after the letter's date");
  }

  // Only the last four digits are kept: they are what the creditor needs to
  // find the account, and all the letter prints.
  const accountNumber = input.accountNumber?.trim() ?? "";
  const accountLast4 = lastFourDigits(accountNumber);
  if (accountNumber && !accountLast4) return badRequest(ACCOUNT_DIGITS);
  if (!input.generateLetter && !input.letterContent?.trim()) {
    return badRequest("Letter content is required when generateLetter is false");
  }

  try {
    let letterContent = input.letterContent ?? "";
    if (input.generateLetter) {
      if (!accountLast4) return badRequest(ACCOUNT_DIGITS);
      const profile = await loadMailingIdentity(user.id);
      if (!profile.complete) return profileIncomplete(profile.missing);
      const identifying = findIdentifyingText(
        [
          { label: "The creditor name", value: input.creditorName },
          { label: "The reason for the late payment", value: input.reason },
          { label: "Your account of what happened", value: input.circumstances },
        ],
        profile.identity,
      );
      if (identifying) return badRequest(identifying);

      letterContent = await negotiationService.generateGoodwillLetter({
        sender: profile.identity,
        creditorName: input.creditorName,
        latePaymentDate: input.latePaymentDate,
        letterDate,
        reason: input.reason,
        accountLast4,
        circumstances: input.circumstances,
        customerFor: input.customerFor,
        otherLatePayments: input.otherLatePayments,
      });
    }

    const letter = await db.goodwill.createGoodwillLetter({
      userId: user.id,
      creditorName: input.creditorName,
      accountNumber: accountLast4 ?? undefined,
      latePaymentDate: new Date(`${input.latePaymentDate}T00:00:00Z`),
      reason: input.reason,
      letterContent,
      status: "draft",
    });

    await auditLogger.logAIInteraction({
      userId: user.id,
      action: "create_goodwill_letter",
      input: { creditorName: input.creditorName, generated: input.generateLetter },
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
