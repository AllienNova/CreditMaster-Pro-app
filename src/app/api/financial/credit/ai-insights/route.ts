import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withPermission } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import {
  analyseCreditFactors,
  type CreditAccountInput,
} from "@/lib/credit-monitoring/credit-factor-analysis";

/**
 * GET /api/financial/credit/ai-insights
 *
 * Credit factor analysis for the caller's own file.
 *
 * This route performed no data access and returned the same object to every
 * user: "currently at 42% utilization", "100% on-time for 24 months", a Chase
 * hard inquiry on their Experian report, and a predicted score of 728 in 30
 * days at 87% confidence. Those are claims about a person's credit file, which
 * makes fabricating them worse than most of this class.
 *
 * It now reads `credit_accounts` and `credit_alerts` and computes the factors
 * from what is actually recorded. FICO's category weights are published, so
 * the framework is fine to use; what was wrong was the values inside it.
 *
 * **`predictions` is returned empty, deliberately.** A future score cannot be
 * computed from an account snapshot: the model is proprietary and the inputs
 * are partial. A predicted score carrying a confidence percentage is invention
 * twice over, and `_meta.unsupportedFields` says so rather than leaving the
 * client to wonder why the array is empty.
 */

const UNSUPPORTED = ["predictions"] as const;

type AccountRow = {
  account_type: string | null;
  balance: number | string | null;
  credit_limit: number | string | null;
  payment_status: string | null;
  payment_history: unknown;
  opened_date: string | null;
  closed_date: string | null;
};

type AlertRow = {
  id: string;
  type: string;
  severity: string | null;
  title: string | null;
  message: string | null;
  created_at: string | null;
};

const optionalNum = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

function toAccountInput(row: AccountRow): CreditAccountInput {
  return {
    accountType: row.account_type,
    balance: optionalNum(row.balance),
    creditLimit: optionalNum(row.credit_limit),
    paymentStatus: row.payment_status,
    paymentHistory: Array.isArray(row.payment_history)
      ? (row.payment_history as string[])
      : typeof row.payment_history === "string"
        ? row.payment_history
        : null,
    openedDate: row.opened_date,
    closedDate: row.closed_date,
  };
}

/** Severities the screen understands; anything else is shown at medium. */
function toSeverity(value: string | null): "low" | "medium" | "high" {
  const v = (value ?? "").trim().toLowerCase();
  if (v === "low") return "low";
  if (v === "high" || v === "critical") return "high";
  return "medium";
}

export const GET = withPermission(
  "financial:read",
  async (_request: NextRequest, user: AuthedUser) => {
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
      );

      const [accountsResult, alertsResult] = await Promise.all([
        supabase
          .from("credit_accounts")
          .select(
            "account_type, balance, credit_limit, payment_status, payment_history, opened_date, closed_date",
          )
          .eq("user_id", user.id),
        supabase
          .from("credit_alerts")
          .select("id, type, severity, title, message, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(10),
      ]);

      // A failed read is not a clean credit file. Returning an empty analysis
      // here would render as "nothing to worry about", which on this screen is
      // the most expensive thing it could wrongly say.
      if (accountsResult.error) {
        throw new Error(`Failed to load credit accounts: ${accountsResult.error.message}`);
      }
      if (alertsResult.error) {
        throw new Error(`Failed to load credit alerts: ${alertsResult.error.message}`);
      }

      const accounts = ((accountsResult.data ?? []) as AccountRow[]).map(toAccountInput);
      const analysis = analyseCreditFactors(accounts);

      const alerts = ((alertsResult.data ?? []) as AlertRow[]).map((row) => ({
        id: row.id,
        type: row.type,
        severity: toSeverity(row.severity),
        title: row.title ?? "Credit alert",
        description: row.message ?? "",
        date: row.created_at ?? new Date().toISOString(),
        // Whether the user can act is a product decision per alert type that
        // nothing records, so it is not asserted.
        actionable: false,
      }));

      return NextResponse.json({
        success: true,
        data: {
          factorAnalysis: analysis.factors.map((f) => ({
            factor: f.factor,
            currentImpact: f.currentImpact,
            // The published category weight, signed by whether it is helping.
            impactScore: f.currentImpact === "negative" ? -f.weight : f.weight,
            description: f.description,
            recommendation: f.recommendation,
            measured: f.measured,
            unit: f.unit,
          })),
          improvementOpportunities: analysis.factors
            .filter((f) => f.recommendation)
            .map((f, index) => ({
              id: `factor-${index}`,
              factor: f.factor,
              description: f.recommendation as string,
              weight: f.weight,
            })),
          alerts,
          overallHealthScore: analysis.healthScore,
          recommendedActions: analysis.recommendedActions,
          measurements: {
            accountsAnalyzed: analysis.accountsAnalyzed,
            utilizationPercent: analysis.utilizationPercent,
            onTimePercent: analysis.onTimePercent,
            oldestAccountYears: analysis.oldestAccountYears,
            averageAccountYears: analysis.averageAccountYears,
            accountTypeCount: analysis.accountTypeCount,
            recentlyOpenedCount: analysis.recentlyOpenedCount,
          },

          // Not derivable from an account snapshot.
          predictions: [],
        },
        _meta: {
          generatedAt: new Date().toISOString(),
          accountsAnalyzed: accounts.length,
          alertsFound: alerts.length,
          dataSourcesUsed: ["credit_accounts", "credit_alerts"],
          unsupportedFields: UNSUPPORTED,
          unsupportedReason:
            "A future credit score cannot be computed from an account snapshot; the scoring model is proprietary and the inputs are partial.",
        },
      });
    } catch (error) {
      console.error("Error building credit insights:", error);

      return NextResponse.json({
        degraded: true,
        success: true,
        data: {
          factorAnalysis: [],
          improvementOpportunities: [],
          alerts: [],
          overallHealthScore: 0,
          recommendedActions: [],
          measurements: null,
          predictions: [],
        },
        _meta: {
          generatedAt: new Date().toISOString(),
          fallback: true,
          unsupportedFields: UNSUPPORTED,
        },
      });
    }
  },
);
