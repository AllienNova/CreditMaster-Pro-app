import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withPermission } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import {
  analyseBills,
  type NegotiationOutcomeInput,
  type RecurringBillInput,
} from "@/lib/financial/bill-optimization";

/**
 * GET /api/financial/bills/optimizations
 *
 * Analysis of the caller's own recurring bills.
 *
 * This route read nothing. It returned the same object to every user, and the
 * object gave instructions: phone your ISP, "mention competitor pricing from
 * Spectrum ($59.99/mo)", note that "you've been a customer for 2+ years", and
 * expect an 85% chance of success. It also advised cancelling a streaming
 * service that had a "usageScore" of 25 and was "last used 45 days ago". None
 * of those facts existed. A user following the advice would quote a rival's
 * price that may never have been offered, about a tenure nobody checked, on a
 * bill they may not hold.
 *
 * It now reads `recurring_bills` and `bill_negotiation_outcomes` and reports
 * what those rows support: what each bill costs per month, where bills cluster
 * in the month, which bills are being charged above their own average, and the
 * user's real negotiation record.
 *
 * **`estimatedSavings`, `successProbability`, `usageScore`, `lastUsed`,
 * negotiation `tips` and keep/cancel `recommendation` are gone, not emptied.**
 * The first two need market rates for a named provider in a named area, which
 * this system does not hold. The rest need usage telemetry that does not
 * exist. `_meta.unsupportedFields` names them so the client is not left
 * wondering why an array is empty.
 */

const UNSUPPORTED = [
  "estimatedSavings",
  "savingsPercentage",
  "successProbability",
  "bestTimeToCall",
  "tips",
  "usageScore",
  "lastUsed",
  "recommendation",
  "alternativeSuggestion",
] as const;

type BillRow = {
  id: string;
  name: string | null;
  category: string | null;
  amount: number | string | null;
  frequency: string | null;
  due_day: number | null;
  last_paid_amount: number | string | null;
  average_amount: number | string | null;
  is_variable: boolean | null;
  provider: string | null;
  status: string | null;
};

type OutcomeRow = {
  success: boolean | null;
  savings_achieved: number | string | null;
  previous_monthly_rate: number | string | null;
  new_monthly_rate: number | string | null;
};

/** DECIMAL columns arrive as strings from some drivers. */
const optionalNum = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

function toBillInput(row: BillRow): RecurringBillInput {
  return {
    id: row.id,
    name: row.name ?? "Untitled bill",
    category: row.category,
    amount: optionalNum(row.amount) ?? NaN,
    frequency: row.frequency,
    dueDay: row.due_day,
    lastPaidAmount: optionalNum(row.last_paid_amount),
    averageAmount: optionalNum(row.average_amount),
    isVariable: row.is_variable,
    provider: row.provider,
    status: row.status,
  };
}

function toOutcomeInput(row: OutcomeRow): NegotiationOutcomeInput {
  return {
    success: row.success,
    savingsAchieved: optionalNum(row.savings_achieved),
    previousMonthlyRate: optionalNum(row.previous_monthly_rate),
    newMonthlyRate: optionalNum(row.new_monthly_rate),
  };
}

export const GET = withPermission(
  "financial:read",
  async (_request: NextRequest, user: AuthedUser) => {
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
      );

      const [billsResult, outcomesResult] = await Promise.all([
        supabase
          .from("recurring_bills")
          .select(
            "id, name, category, amount, frequency, due_day, last_paid_amount, average_amount, is_variable, provider, status",
          )
          .eq("user_id", user.id),
        supabase
          .from("bill_negotiation_outcomes")
          .select(
            "success, savings_achieved, previous_monthly_rate, new_monthly_rate",
          )
          .eq("user_id", user.id),
      ]);

      // A failed read is not "no bills". Zeroes here would render as a user
      // with nothing to optimise, which is a different statement entirely.
      if (billsResult.error) {
        throw new Error(`Failed to load recurring bills: ${billsResult.error.message}`);
      }
      if (outcomesResult.error) {
        throw new Error(
          `Failed to load negotiation outcomes: ${outcomesResult.error.message}`,
        );
      }

      const bills = ((billsResult.data ?? []) as BillRow[]).map(toBillInput);
      const outcomes = ((outcomesResult.data ?? []) as OutcomeRow[]).map(
        toOutcomeInput,
      );
      const analysis = analyseBills(bills, outcomes);

      return NextResponse.json({
        success: true,
        data: {
          bills: analysis.bills,
          monthlyTotal: analysis.monthlyTotal,
          byCategory: analysis.byCategory,

          // Where the user's own bills bunch up. The old version claimed to
          // know their paycheck schedule; this only knows their due days.
          dueDateClusters: analysis.dueDateClusters,

          // Charged above its own rolling average — a fact from the row, not
          // a comparison against a market rate nobody has.
          amountIncreases: analysis.amountIncreases,

          variableBills: analysis.variableBills,

          // The user's real record, or null when they have never negotiated.
          negotiation: analysis.negotiation,
        },
        _meta: {
          generatedAt: new Date().toISOString(),
          billsAnalyzed: analysis.bills.length,
          unreadableFrequencyCount: analysis.unreadableFrequencyCount,
          unusableAmountCount: analysis.unusableAmountCount,
          negotiationsRecorded: outcomes.length,
          dataSourcesUsed: ["recurring_bills", "bill_negotiation_outcomes"],
          unsupportedFields: UNSUPPORTED,
          unsupportedReason:
            "Savings estimates and success probabilities need market rates for a named provider, and usage scores need telemetry. This system holds neither, so the figures are absent rather than guessed.",
        },
      });
    } catch (error) {
      console.error("Error building bill optimizations:", {
        name: error instanceof Error ? error.name : "UnknownError",
        message: error instanceof Error ? error.message : String(error),
      });

      // 503, not 200. The read failed, and an HTTP success would make the
      // failure invisible to monitoring — it could only ever alert on the
      // easy case. `degraded` tells the client to say so rather than render
      // the empty body as a user with no bills; the empty body is there so a
      // client that ignores the flag still cannot show invented figures.
      return NextResponse.json(
        {
          degraded: true,
          success: false,
          error: "Bill analysis is temporarily unavailable",
          data: {
            bills: [],
            monthlyTotal: 0,
            byCategory: [],
            dueDateClusters: [],
            amountIncreases: [],
            variableBills: [],
            negotiation: null,
          },
          _meta: {
            generatedAt: new Date().toISOString(),
            fallback: true,
            unsupportedFields: UNSUPPORTED,
          },
        },
        { status: 503 },
      );
    }
  },
);
