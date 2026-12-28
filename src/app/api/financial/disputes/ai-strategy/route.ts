import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withPermission } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import type { CreditReportItem } from "@/lib/credit-repair/ai-dispute-analyzer";
import {
  bureauOf,
  toCreditReportItem,
  type AccountJoinRow,
} from "@/lib/credit-repair/credit-account-items";
import { itemsToCheck } from "@/lib/credit-repair/items-to-check";

/**
 * GET /api/financial/disputes/ai-strategy
 *
 * The negative items on the caller's own credit reports, with what to compare
 * on each one.
 *
 * It used to rank them by a "success probability", promise score points and
 * name a dispute reason for each. Those figures were constants per reason, not
 * outcomes anyone measured, and the reasons ("this account does not belong to
 * me") were claims only the user can make.
 */
export const GET = withPermission(
  "financial:read",
  async (_request: NextRequest, user: AuthedUser) => {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );

    const { data, error } = await supabase
      .from("credit_accounts")
      .select(
        "id, account_type, creditor_name, account_number, balance, credit_limit, payment_status, opened_date, payment_history, credit_reports!inner(bureau)",
      )
      .eq("user_id", user.id);

    // A failed read is an error, never "you have nothing to check".
    if (error) {
      console.error("Loading credit accounts failed:", error.message);
      return NextResponse.json(
        { success: false, error: "Your credit accounts could not be loaded." },
        { status: 500 },
      );
    }

    const items = ((data ?? []) as unknown as AccountJoinRow[])
      .map((row) => {
        const bureau = bureauOf(row);
        return bureau ? toCreditReportItem(row, bureau) : null;
      })
      .filter((item): item is CreditReportItem => item !== null);

    return NextResponse.json({
      success: true,
      data: { items: itemsToCheck(items), accountsRead: items.length },
    });
  },
);
