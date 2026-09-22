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
  try {
    const body = (await request.json()) as {
      bureau?: unknown;
      status?: unknown;
      confirmationNumber?: unknown;
    };

    const bureau = body.bureau as Bureau;
    const status = body.status as FreezeStatus;
    if (!BUREAUS.includes(bureau) || !STATUSES.includes(status)) {
      return NextResponse.json(
        { success: false, error: "bureau and status are required and must be valid" },
        { status: 400 },
      );
    }

    const confirmationNumber =
      typeof body.confirmationNumber === "string" && body.confirmationNumber.trim()
        ? body.confirmationNumber.trim()
        : null;

    const supabase = serviceClient();
    const now = new Date().toISOString();

    const { error: upsertError } = await supabase
      .from("credit_freeze_status")
      .upsert(
        {
          user_id: user.id,
          bureau,
          status,
          confirmation_number: confirmationNumber,
          reported_at: now,
          updated_at: now,
        },
        { onConflict: "user_id,bureau" },
      );

    if (upsertError) {
      throw new Error(`Failed to save freeze status: ${upsertError.message}`);
    }

    // The log is what the user can show a lender or a court, so an unknown
    // status records no event rather than an invented one.
    if (status !== "unknown") {
      const { error: eventError } = await supabase
        .from("credit_freeze_events")
        .insert({
          user_id: user.id,
          bureau,
          action: status === "frozen" ? "freeze" : "unfreeze",
          occurred_at: now,
        });

      if (eventError) {
        throw new Error(`Failed to record freeze event: ${eventError.message}`);
      }
    }

    return NextResponse.json({ success: true, bureau, status, reportedAt: now });
  } catch (error) {
    console.error("[credit-builder/freeze-status] PUT failed", error);
    return NextResponse.json(
      { success: false, error: "Failed to save freeze status" },
      { status: 500 },
    );
  }
});
