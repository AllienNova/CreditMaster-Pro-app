import { NextRequest, NextResponse } from "next/server";
import { withPermission } from "@/lib/auth/api-guard";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import type { AuthedUser } from "@/lib/auth/api-guard";
import type { CreditReportItem } from "@/lib/credit-repair/ai-dispute-analyzer";
import {
  bureauOf,
  toCreditReportItem,
  type AccountJoinRow,
} from "@/lib/credit-repair/credit-account-items";
import {
  buildRoadmap,
  emptyRoadmap,
  type BuilderActionRow,
  type ScorePoint,
} from "@/lib/credit-builder/roadmap";

/**
 * GET /api/financial/credit-builder/ai-roadmap
 *
 * The caller's credit-building roadmap, derived from their own recorded
 * actions, their own score history and their own accounts.
 *
 * This route previously performed NO data access. Every user received the same
 * invented plan: "Pay $1,200 toward Chase card (currently 78% utilization)",
 * "Pay $800 toward Discover card", a 665 target, a 30-day estimate and a
 * per-milestone success probability — naming two creditors most callers do not
 * have, about balances nobody had read.
 *
 * All derivation lives in `@/lib/credit-builder/roadmap`, which is pure and
 * unit-tested; this route is the data access and nothing else.
 */

const ACCOUNT_COLUMNS =
  "id, account_type, creditor_name, account_number, balance, credit_limit, " +
  "payment_status, opened_date, payment_history, credit_reports!inner(bureau)";

const ACTION_COLUMNS =
  "id, action_type, category, title, points_impact, completed, completed_at, created_at";

export const GET = withPermission(
  "financial:read",
  async (_request: NextRequest, user: AuthedUser) => {
    try {
      // Service role: every query below is scoped by user_id, which is
      // load-bearing (see service-role.ts).
      const supabase = getServiceRoleClient();

      const [actionsResult, scoresResult, accountsResult] = await Promise.all([
        supabase
          .from("credit_builder_actions")
          .select(ACTION_COLUMNS)
          .eq("user_id", user.id),
        // One row per bureau per report (Q4): progress is measured per
        // bureau, so the bureau comes with every score.
        supabase
          .from("credit_score_history")
          .select("bureau, score, recorded_at")
          .eq("user_id", user.id)
          .order("recorded_at", { ascending: true }),
        supabase
          .from("credit_accounts")
          .select(ACCOUNT_COLUMNS)
          .eq("user_id", user.id),
      ]);

      // A query failure is NOT an empty result. An empty roadmap reads as
      // "nothing to do", which is a claim about the caller's credit that we
      // would be making without having read it.
      for (const [name, result] of [
        ["credit_builder_actions", actionsResult],
        ["credit_score_history", scoresResult],
        ["credit_accounts", accountsResult],
      ] as const) {
        if (result.error) {
          throw new Error(`Failed to load ${name}: ${result.error.message}`);
        }
      }

      // A reading with no time cannot be placed before or after another.
      const scores: ScorePoint[] = (
        (scoresResult.data ?? []) as {
          bureau: string | null;
          score: number | null;
          recorded_at: string | null;
        }[]
      ).flatMap((row) =>
        typeof row.score === "number" && row.bureau && row.recorded_at
          ? [{ bureau: row.bureau, score: row.score, date: row.recorded_at }]
          : [],
      );

      const items = ((accountsResult.data ?? []) as unknown as AccountJoinRow[])
        .map((row) => {
          const bureau = bureauOf(row);
          return bureau ? toCreditReportItem(row, bureau) : null;
        })
        .filter((item): item is CreditReportItem => item !== null);

      const actions = (actionsResult.data ?? []) as unknown as BuilderActionRow[];

      const meta = {
        dataSourcesUsed: [
          "credit_builder_actions",
          "credit_score_history",
          "credit_accounts",
        ],
        actionsRead: actions.length,
        accountsRead: items.length,
        // Named so an absent roadmap can be told apart from a broken one: with
        // no score on file there is no baseline to express a milestone against,
        // and the roadmap is empty by design rather than by failure.
        scoreOnFile: scores.length > 0,
      };

      if (scores.length === 0) {
        return NextResponse.json({ success: true, data: emptyRoadmap(), _meta: meta });
      }

      return NextResponse.json({
        success: true,
        data: buildRoadmap({ actions, scores, items }),
        _meta: meta,
      });
    } catch (error) {
      console.error("[credit-builder/ai-roadmap] failed", error);
      return NextResponse.json(
        { success: false, error: "Failed to build credit roadmap" },
        { status: 500 },
      );
    }
  },
);
