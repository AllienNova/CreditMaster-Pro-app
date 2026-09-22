import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withAuth } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";

/**
 * Self-reported credit-freeze state, one row per bureau.
 *
 * ADR-0013 governs what this may hold. Two consequences visible here:
 *
 * - **No PIN.** The PIN is the credential that LIFTS a freeze; holding it
 *   would make this table's compromise worse than leaking the report itself.
 *   Fynvita does not place or lift freezes — the page links out to each
 *   bureau — so nothing in the product needs it. `confirmation_number` is the
 *   bureau's receipt and is not a credential.
 * - **Reported, not verified.** No bureau API here observes freeze state, so
 *   `reportedAt` is when the USER told us, and the UI says so. A badge that
 *   implied we had checked with Experian would be a false claim about the
 *   caller's credit file.
 *
 * The page shipped fetching this route months before it existed and read the
 * 404 as "no data", rendering "Unprotected · 0 of 3 bureaus frozen" to
 * everyone — including users who had frozen all three.
 */

const BUREAUS = ["experian", "equifax", "transunion"] as const;
type Bureau = (typeof BUREAUS)[number];

const STATUSES = ["frozen", "unfrozen", "unknown"] as const;
type FreezeStatus = (typeof STATUSES)[number];

/** Matches the column's CHECK. A bureau receipt is a short reference. */
const MAX_CONFIRMATION_LENGTH = 64;

interface FreezeRow {
  bureau: string;
  status: string;
  confirmation_number: string | null;
  reported_at: string;
}

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

export const GET = withAuth(
  async (_request: NextRequest, user: AuthedUser) => {
    try {
      const { data, error } = await serviceClient()
        .from("credit_freeze_status")
        .select("bureau, status, confirmation_number, reported_at")
        .eq("user_id", user.id);

      // A query failure is not "no freeze on file". Answering 200 with an
      // empty list would render as "Unprotected", which is a claim about the
      // caller's credit file that we would be making without having read one.
      if (error) {
        throw new Error(`Failed to load freeze status: ${error.message}`);
      }

      const byBureau = new Map(
        ((data ?? []) as FreezeRow[]).map((row) => [row.bureau, row]),
      );

      return NextResponse.json({
        success: true,
        // Every bureau is present whether or not a row exists, so the page
        // does not have to distinguish "not reported" from "absent".
        bureaus: BUREAUS.map((id) => {
          const row = byBureau.get(id);
          return {
            id,
            freezeStatus: (row?.status ?? "unknown") as FreezeStatus,
            confirmationNumber: row?.confirmation_number ?? undefined,
            lastUpdated: row?.reported_at ?? undefined,
          };
        }),
        selfReported: true,
      });
    } catch (error) {
      console.error("[credit-builder/freeze-status] GET failed", error);
      return NextResponse.json(
        { success: false, error: "Failed to load freeze status" },
        { status: 500 },
      );
    }
  },
);

export const PUT = withAuth(async (request: NextRequest, user: AuthedUser) => {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    // Unparseable JSON is the caller's mistake, not a server fault; letting it
    // fall into the catch below reported it as a 500.
    return NextResponse.json(
      { success: false, error: "Request body must be valid JSON" },
      { status: 400 },
    );
  }

  // `null` is VALID JSON, so it survives the parse above and only fails on the
  // first property read — which the catch below would have reported as a 500,
  // blaming the server for a malformed request. Arrays and bare scalars read as
  // `undefined` rather than throwing, so they reached a 400 by accident; being
  // explicit means the shape is checked where it is stated, not inferred from
  // what a property access happens to do.
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return NextResponse.json(
      { success: false, error: "Request body must be a JSON object" },
      { status: 400 },
    );
  }
  const body = parsed as {
    bureau?: unknown;
    status?: unknown;
    confirmationNumber?: unknown;
  };

  try {
    const bureau = body.bureau as Bureau;
    const status = body.status as FreezeStatus;
    if (!BUREAUS.includes(bureau) || !STATUSES.includes(status)) {
      return NextResponse.json(
        { success: false, error: "bureau and status are required and must be valid" },
        { status: 400 },
      );
    }

    const rawConfirmation =
      typeof body.confirmationNumber === "string"
        ? body.confirmationNumber.trim()
        : "";
    if (rawConfirmation.length > MAX_CONFIRMATION_LENGTH) {
      return NextResponse.json(
        {
          success: false,
          error: `confirmationNumber must be ${MAX_CONFIRMATION_LENGTH} characters or fewer`,
        },
        { status: 400 },
      );
    }
    const confirmationNumber = rawConfirmation || null;

    // One statement, one transaction. Writing the status and appending the
    // event separately meant a re-submit of a state the user was already in
    // appended a second event, and a failure between the two left the status
    // ahead of the log — in a log the ADR says a user can show a lender.
    const { data, error } = await serviceClient().rpc("record_freeze_status", {
      p_user_id: user.id,
      p_bureau: bureau,
      p_status: status,
      p_confirmation: confirmationNumber,
    });

    if (error) {
      throw new Error(`Failed to save freeze status: ${error.message}`);
    }

    const row = (Array.isArray(data) ? data[0] : data) as
      | { status_changed?: boolean; reported_at?: string }
      | null;

    return NextResponse.json({
      success: true,
      bureau,
      status,
      reportedAt: row?.reported_at ?? new Date().toISOString(),
      // False when the caller re-confirmed a state they were already in, so a
      // client can tell "saved" from "nothing happened".
      statusChanged: row?.status_changed ?? false,
    });
  } catch (error) {
    console.error("[credit-builder/freeze-status] PUT failed", error);
    return NextResponse.json(
      { success: false, error: "Failed to save freeze status" },
      { status: 500 },
    );
  }
});
