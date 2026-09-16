import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withPermission } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import {
  createDisputeAnalyzer,
  DISPUTE_REASONS,
  type CreditReportItem,
  type DisputeStrategy,
} from "@/lib/credit-repair/ai-dispute-analyzer";
import {
  describeItem,
  toCreditReportItem,
  type CreditAccountRow,
} from "@/lib/credit-repair/credit-account-items";

/**
 * GET /api/financial/disputes/ai-strategy
 *
 * Dispute strategy for the caller's own credit accounts.
 *
 * This route previously performed NO data access at all: it returned a
 * hardcoded object naming "Capital One" with a 78% success probability to every
 * user on every request. A fabricated success probability about a legal process
 * is the most harmful item in that class, so it reads the user's real accounts
 * and runs the existing rules-based analyzer over them.
 *
 * What is genuinely derived, and what is deliberately absent:
 *
 * - `opportunities`, `evidenceAssessments` and `overallSuccessScore` come from
 *   `AIDisputeAnalyzer`, which is deterministic (no randomness) and keys off
 *   each account's real type, status, open date and payment history.
 * - `templates` is the FCRA reason catalog, presented as general reference
 *   rather than as anything specific to this user.
 * - `timelinePredictions` carries the statutory resolution window from that
 *   catalog, and `milestones: []`. A per-dispute milestone schedule is not
 *   derivable from anything the system knows, and inventing one is what this
 *   change exists to remove.
 */

const NO_STRATEGY_STEPS = [
  "Link a credit report so disputable items can be identified",
  "Once accounts are imported, this page ranks them by success probability",
];

type AccountJoinRow = CreditAccountRow & {
  credit_reports: { bureau: string | null } | { bureau: string | null }[] | null;
};

/** Supabase returns an embedded row as an object or a one-element array. */
function bureauOf(row: AccountJoinRow): CreditReportItem["bureau"] | null {
  const embedded = Array.isArray(row.credit_reports)
    ? row.credit_reports[0]
    : row.credit_reports;
  const value = (embedded?.bureau ?? "").trim().toLowerCase();
  return value === "experian" || value === "equifax" || value === "transunion"
    ? value
    : null;
}

function toDifficulty(confidence: number): "easy" | "medium" | "hard" {
  if (confidence >= 0.75) return "easy";
  if (confidence >= 0.55) return "medium";
  return "hard";
}

function toEvidenceStrength(score: number): "strong" | "moderate" | "weak" {
  if (score >= 80) return "strong";
  if (score >= 60) return "moderate";
  return "weak";
}

function toOpportunity(
  strategy: DisputeStrategy,
  item: CreditReportItem,
  rank: number,
) {
  return {
    id: strategy.itemId,
    itemType: item.type,
    itemDescription: describeItem(item),
    bureau: item.bureau,
    successProbability: Math.round(strategy.confidenceScore * 100),
    estimatedImpact: strategy.estimatedImpact.scoreIncrease,
    recommendedStrategy: strategy.primaryReason.description,
    strategyDescription: strategy.primaryReason.legalBasis,
    difficulty: toDifficulty(strategy.confidenceScore),
    timeline: `${strategy.primaryReason.timeToResolve} days`,
    priority: rank === 0 ? "high" : rank < 3 ? "medium" : "low",
  } as const;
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
        .select(
          "id, account_type, creditor_name, account_number, balance, credit_limit, payment_status, opened_date, payment_history, credit_reports!inner(bureau)",
        )
        .eq("user_id", user.id);

      // A query failure is NOT an empty result. Returning [] here would render
      // as a confident "no disputable items", which is the opposite of true.
      if (error) {
        throw new Error(`Failed to load credit accounts: ${error.message}`);
      }

      const items = ((data ?? []) as unknown as AccountJoinRow[])
        .map((row) => {
          const bureau = bureauOf(row);
          return bureau ? toCreditReportItem(row, bureau) : null;
        })
        .filter((item): item is CreditReportItem => item !== null);

      const analyzer = createDisputeAnalyzer({
        userId: user.id,
        aggressiveness: "moderate",
        prioritize: "success_rate",
      });
      const analysis = await analyzer.analyzeItems(items);

      const byId = new Map(items.map((item) => [item.id, item]));
      const ordered = analysis.prioritizedItems
        .map((id) => analysis.strategies.find((s) => s.itemId === id))
        .filter((s): s is DisputeStrategy => Boolean(s));

      const opportunities = ordered
        .map((strategy, rank) => {
          const item = byId.get(strategy.itemId);
          return item ? toOpportunity(strategy, item, rank) : null;
        })
        .filter((o): o is NonNullable<typeof o> => o !== null);

      const evidenceAssessments = ordered.map((strategy) => {
        const item = byId.get(strategy.itemId);
        const score = Math.round(strategy.confidenceScore * 100);
        return {
          itemId: strategy.itemId,
          itemDescription: item ? describeItem(item) : strategy.itemId,
          evidenceStrength: toEvidenceStrength(score),
          strengthScore: score,
          missingEvidence: strategy.supportingDocuments,
          recommendations: strategy.warnings.length
            ? strategy.warnings
            : [strategy.aiAnalysis],
        };
      });

      // One prediction per distinct reason actually recommended, so the list
      // reflects this user's items rather than a fixed catalogue.
      const seenReasons = new Set<string>();
      const timelinePredictions = ordered
        .filter((s) => {
          if (seenReasons.has(s.primaryReason.code)) return false;
          seenReasons.add(s.primaryReason.code);
          return true;
        })
        .map((s) => ({
          disputeType: s.primaryReason.description,
          estimatedDays: s.primaryReason.timeToResolve,
          confidence: Math.round(s.primaryReason.successRate * 100),
          milestones: [] as Array<{ day: number; event: string }>,
        }));

      const templates = Object.values(DISPUTE_REASONS).map((reason) => ({
        id: reason.code,
        name: reason.description,
        description: reason.legalBasis,
        successRate: Math.round(reason.successRate * 100),
        bestFor: [] as string[],
        steps: [] as string[],
        legalBasis: reason.legalBasis,
      }));

      const recommendedNextSteps = opportunities.length
        ? [
            `Start with ${opportunities[0].itemDescription} — highest success probability at ${opportunities[0].successProbability}%`,
            ...opportunities
              .slice(1, 4)
              .map(
                (o) =>
                  `Then ${o.itemDescription} via ${o.recommendedStrategy} (${o.timeline})`,
              ),
            "Keep written records of every communication with creditors and bureaus",
          ]
        : NO_STRATEGY_STEPS;

      return NextResponse.json({
        success: true,
        data: {
          opportunities,
          templates,
          evidenceAssessments,
          timelinePredictions,
          overallSuccessScore: Math.round(
            analysis.overallImpact.successProbability * 100,
          ),
          recommendedNextSteps,
        },
        _meta: {
          generatedAt: new Date().toISOString(),
          accountsAnalyzed: items.length,
          negativeItems: analysis.strategies.length,
          dataSourcesUsed: ["credit_accounts", "ai-dispute-analyzer"],
        },
      });
    } catch (error) {
      console.error("Error building dispute AI strategy:", error);

      // Degraded, and SAYS SO. This used to answer a failed upstream call with
      // `success: false`, which is indistinguishable from a real empty result —
      // the caller could not tell a genuine "no insights yet" from an outage.
      return NextResponse.json({
        degraded: true,
        success: true,
        data: {
          opportunities: [],
          templates: [],
          evidenceAssessments: [],
          timelinePredictions: [],
          overallSuccessScore: 0,
          recommendedNextSteps: [
            "Unable to load strategy recommendations at this time",
          ],
        },
        _meta: {
          generatedAt: new Date().toISOString(),
          fallback: true,
        },
      });
    }
  },
);
