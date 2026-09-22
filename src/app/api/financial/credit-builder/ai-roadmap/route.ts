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
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
      );

      const [actionsResult, scoresResult, accountsResult] = await Promise.all([
        supabase
          .from("credit_builder_actions")
          .select(ACTION_COLUMNS)
          .eq("user_id", user.id),
        supabase
          .from("credit_scores")
          .select("score, score_date")
          .eq("user_id", user.id)
          .order("score_date", { ascending: true }),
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
        ["credit_scores", scoresResult],
        ["credit_accounts", accountsResult],
      ] as const) {
        if (result.error) {
          throw new Error(`Failed to load ${name}: ${result.error.message}`);
        }
      }

      const scores: ScorePoint[] = (
        (scoresResult.data ?? []) as { score: number; score_date: string }[]
      )
        .filter((row) => typeof row.score === "number")
        .map((row) => ({ score: row.score, date: row.score_date }));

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
          "credit_scores",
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
