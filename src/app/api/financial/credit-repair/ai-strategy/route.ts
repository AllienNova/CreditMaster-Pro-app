import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withPermission } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import {
  createDisputeAnalyzer,
  type CreditReportItem,
} from "@/lib/credit-repair/ai-dispute-analyzer";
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
 * The caller's repair strategy, derived from their own accounts and their own
 * recorded score.
 *
 * This route previously performed NO data access. Every user received the same
 * invented plan: a "Capital One" late payment at 85% success, a $1,200 medical
 * collection, an $8,700 paydown, a 620 score climbing to 720, and an "82%
 * overall success probability". A fabricated success probability attached to
 * FCRA dispute advice is the most harmful item in that class.
 *
 * All derivation lives in `@/lib/credit-repair/repair-strategy`, which is pure
 * and unit-tested; this route is the data access and nothing else.
 */

const ACCOUNT_COLUMNS =
  "id, account_type, creditor_name, account_number, balance, credit_limit, " +
  "payment_status, opened_date, payment_history, credit_reports!inner(bureau)";

/**
 * Most recently recorded score, or null when the user has none on file.
 *
 * A query failure is not "no score on file": predictions anchored to a
 * baseline we failed to read would be the same defect in a new costume, so it
 * throws rather than degrading to null.
 */
function readLatestScore(
  query: PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<number | null> {
  return Promise.resolve(query).then(({ data, error }) => {
    if (error) {
      throw new Error(`Failed to load credit score: ${error.message}`);
    }
    const score = (data as { score?: unknown } | null)?.score;
    return typeof score === "number" && Number.isFinite(score) ? score : null;
  });
}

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

      const analyzer = createDisputeAnalyzer({
        userId: user.id,
        aggressiveness: "moderate",
        prioritize: "reason_priority",
      });

      const [analysis, currentScore] = await Promise.all([
        analyzer.analyzeItems(items),
        readLatestScore(
          supabase
            .from("credit_scores")
            .select("score")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ),
      ]);

      return NextResponse.json({
        success: true,
        data: buildRepairStrategy({ items, analysis, currentScore }),
        _meta: {
          dataSourcesUsed: [
            "credit_accounts",
            "credit_scores",
            "ai-dispute-analyzer",
            "credit-score-simulator",
          ],
          accountsRead: items.length,
          // Named so a reader can tell an absent prediction from a broken one:
          // with no score on file the impact and timeline lists are empty by
          // design rather than by failure.
          scoreOnFile: currentScore !== null,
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
