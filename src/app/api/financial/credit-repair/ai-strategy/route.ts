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
import {
  buildRepairStrategy,
  emptyRepairStrategy,
} from "@/lib/credit-repair/repair-strategy";

/**
 * GET /api/financial/credit-repair/ai-strategy
 *
 * The caller's repair plan, derived from their own accounts. It carries no
 * point values, success percentages or projected scores: see the note in
 * `repair-strategy.ts` on why they are not sent at all.
 *
 * All derivation lives in `@/lib/credit-repair/repair-strategy`, which is pure
 * and unit-tested; this route is the data access and nothing else.
 */

const ACCOUNT_COLUMNS =
  "id, account_type, creditor_name, account_number, balance, credit_limit, " +
  "payment_status, opened_date, payment_history, credit_reports!inner(bureau)";

export const GET = withPermission(
  "financial:read",
  async (_request: NextRequest, user: AuthedUser) => {
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
      );

      const { data, error } = await supabase
        .from("credit_accounts")
        .select(ACCOUNT_COLUMNS)
        .eq("user_id", user.id);

      // A query failure is NOT an empty result. Returning an empty strategy
      // here would render as a confident "nothing to repair".
      if (error) {
        throw new Error(`Failed to load credit accounts: ${error.message}`);
      }

      const items = ((data ?? []) as unknown as AccountJoinRow[])
        .map((row) => {
          const bureau = bureauOf(row);
          return bureau ? toCreditReportItem(row, bureau) : null;
        })
        .filter((item): item is CreditReportItem => item !== null);

      if (items.length === 0) {
        return NextResponse.json({
          success: true,
          data: emptyRepairStrategy(),
          _meta: { dataSourcesUsed: ["credit_accounts"], accountsRead: 0 },
        });
      }

      return NextResponse.json({
        success: true,
        data: buildRepairStrategy(items),
        _meta: {
          dataSourcesUsed: ["credit_accounts"],
          accountsRead: items.length,
        },
      });
    } catch (error) {
      console.error("[credit-repair/ai-strategy] failed", error);
      return NextResponse.json(
        { success: false, error: "Failed to build repair strategy" },
        { status: 500 },
      );
    }
  },
);
