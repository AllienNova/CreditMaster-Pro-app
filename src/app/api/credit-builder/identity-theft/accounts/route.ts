import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withAuth } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";

/**
 * Accounts the caller has reported as fraudulently opened in their name.
 *
 * ADR-0013 keeps only the last four digits (`account_mask`). A full account
 * number on an account the user is DISPUTING is data the product has no use
 * for and every reason not to hold: it is not needed to file the dispute, and
 * it is exactly what an attacker would want from this table.
 *
 * The page shipped fetching this route before it existed, read the 404 as an
 * empty list, and showed "no fraudulent accounts" to everyone.
 */

interface FraudRow {
  id: string;
  type: string;
  creditor: string;
  account_mask: string | null;
  date_opened: string | null;
  amount_owed: number | string | null;
  status: string;
  reported_to: string[] | null;
  dispute_date: string | null;
  resolution_date: string | null;
  notes: string | null;
}

/** `numeric` arrives as a string from PostgREST; `null` stays absent, not 0. */
function toAmount(value: number | string | null): number | undefined {
  if (value === null) return undefined;
  const n = typeof value === "number" ? value : Number(value);
  if (Number.isFinite(n)) return n;
  // Postgres `numeric` cannot hold NaN or Infinity, so reaching here means the
  // column's type drifted. Dropping it silently would hide that; the caller
  // still gets `undefined` rather than a rendered NaN.
  console.warn(
    "[identity-theft/accounts] amount_owed was not numeric — column type drift?",
    { received: value },
  );
  return undefined;
}

export const GET = withAuth(async (_request: NextRequest, user: AuthedUser) => {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );

    const { data, error } = await supabase
      .from("fraudulent_accounts")
      .select(
        "id, type, creditor, account_mask, date_opened, amount_owed, status, " +
          "reported_to, dispute_date, resolution_date, notes",
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    // Reporting an empty list on a failed read tells a victim of identity
    // theft that the accounts they filed are gone.
    if (error) {
      throw new Error(`Failed to load fraudulent accounts: ${error.message}`);
    }

    return NextResponse.json({
      success: true,
      // `reported_to` is a text[], which PostgREST's inferred row type
      // does not model, so the narrowing needs the explicit `unknown` hop.
      accounts: ((data ?? []) as unknown as FraudRow[]).map((row) => ({
        id: row.id,
        type: row.type,
        creditor: row.creditor,
        // Named `accountNumber` because that is what the UI reads; the value
        // is the mask, and there is no unmasked value anywhere to send.
        accountNumber: row.account_mask ? `••••${row.account_mask}` : "",
        dateOpened: row.date_opened ?? undefined,
        amountOwed: toAmount(row.amount_owed),
        status: row.status,
        reportedTo: row.reported_to ?? [],
        disputeDate: row.dispute_date ?? undefined,
        resolutionDate: row.resolution_date ?? undefined,
        notes: row.notes ?? "",
      })),
    });
  } catch (error) {
    console.error("[identity-theft/accounts] failed", error);
    return NextResponse.json(
      { success: false, error: "Failed to load fraudulent accounts" },
      { status: 500 },
    );
  }
});
