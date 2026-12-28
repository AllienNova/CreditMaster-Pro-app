/**
 * Deduction Summary API
 *
 * GET /api/tax/deductions/summary[?year=YYYY]
 * Totals the caller's itemised deductions, breaks them down by category, and
 * says whether itemising beats the standard deduction.
 *
 * THE ITEMISE-OR-STANDARD CALL IS THE POINT. A filer takes the LARGER of the
 * two, so the recommendation is a straight comparison and `savings` is the
 * difference in the size of the deduction, which is not the tax saved. It is
 * never negative: if itemising loses, the saving belongs to the standard
 * deduction, not to a negative number attached to itemising.
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { createClient } from "@/lib/supabase/server";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { fetchTaxProfile } from "@/lib/tax/tax-profile-repository";
import {
  getFederalTaxFigures,
  toFederalFilingKey,
} from "@/lib/tax/federal-tax-figures";
import { totalItemizedDeductions } from "@/lib/tax/itemized-deductions";
import { taxFigureErrorResponse } from "@/lib/tax/tax-error-response";
import { FilingStatus } from "@/lib/tax/types/tax-profile.types";

export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  const raw = request.nextUrl.searchParams.get("year");
  let year = new Date().getFullYear();
  if (raw !== null) {
    const parsed = Number(raw);
    if (!Number.isInteger(parsed)) {
      return NextResponse.json(
        { error: "year must be a four-digit year" },
        { status: 400 },
      );
    }
    year = parsed;
  }

  try {
    // idor-audit: pk-owner-checked — SELECT filtered by the authenticated user_id.
    const { data, error } = await getServiceRoleClient()
      .from("tax_deductions")
      .select("category, amount")
      .eq("user_id", user.id)
      .eq("tax_year", year);

    if (error) {
      // A zeroed summary would tell someone to take the standard deduction
      // when their itemised total might well beat it — a recommendation with
      // real money behind it, made from missing data.
      console.error("Failed to read deductions for summary:", error);
      return NextResponse.json(
        { error: "Failed to build deduction summary" },
        { status: 500 },
      );
    }

    const rows = (data ?? []) as {
      category: string;
      amount: string | number;
    }[];
    const totalDeductions = rows.reduce((sum, r) => sum + Number(r.amount), 0);

    const byCategoryMap = new Map<string, number>();
    for (const row of rows) {
      byCategoryMap.set(
        row.category,
        (byCategoryMap.get(row.category) ?? 0) + Number(row.amount),
      );
    }
    const byCategory = [...byCategoryMap.entries()]
      .map(([category, amount]) => ({
        category,
        amount,
        // Guarded: with no deductions the denominator is zero and every
        // percentage would be NaN, which renders as "NaN%" on the screen.
        percentage: totalDeductions > 0 ? (amount / totalDeductions) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    // The filing status drives the threshold, so it comes from the profile.
    const supabase = await createClient();
    const profile = await fetchTaxProfile(user.id, year);
    const figures = getFederalTaxFigures(year);
    const filingKey = toFederalFilingKey(
      profile?.filingStatus ?? FilingStatus.SINGLE,
    );
    const standardDeduction = figures.standardDeduction[filingKey];
    const { total: itemizedTotal, notes } = totalItemizedDeductions(
      figures,
      filingKey,
      byCategoryMap,
      profile?.grossIncome,
    );

    const shouldItemize = itemizedTotal > standardDeduction;

    return NextResponse.json({
      success: true,
      data: {
        // Everything recorded, including kinds that are not itemized.
        totalDeductions,
        itemizedVsStandard: {
          itemizedTotal,
          standardDeduction,
          recommendation: shouldItemize ? "itemize" : "standard",
          // How much larger the better deduction is (not tax saved). Never
          // negative — a losing itemised total does not "cost" anything,
          // because the filer simply takes the standard deduction.
          savings: Math.abs(itemizedTotal - standardDeduction),
        },
        byCategory,
        year,
        // The threshold defaults to single when there is no profile, so the
        // client can tell a real recommendation from an assumed one.
        filingStatusAssumed: !profile,
        notes,
      },
    });
  } catch (error) {
    const figureError = taxFigureErrorResponse(error);
    if (figureError) return figureError;
    console.error("Failed to build deduction summary:", error);
    return NextResponse.json(
      { error: "Failed to build deduction summary" },
      { status: 500 },
    );
  }
});
