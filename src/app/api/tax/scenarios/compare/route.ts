/**
 * Tax Scenario Comparison API
 *
 * POST /api/tax/scenarios/compare
 * Runs several what-ifs and names the one with the lowest total tax.
 *
 * They start from `base` when the caller sends one (the figures on the form)
 * and from the stored profile otherwise. `base` wins because it is what the
 * person is looking at. With neither there is nothing to start from: 409.
 *
 * Shares the scenario mapping with /calculate via @/lib/tax/scenario, so the
 * two endpoints cannot disagree about what `rothConversion` means.
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { createClient } from "@/lib/supabase/server";
import { TaxBracketCalculator } from "@/lib/tax/services/TaxBracketCalculator";
import { fetchTaxProfile } from "@/lib/tax/tax-profile-repository";
import {
  parseEnteredFigures,
  profileFromEnteredFigures,
  type EnteredFigures,
} from "@/lib/tax/entered-figures";
import {
  runScenario,
  ScenarioLimitError,
  validateScenario,
  type ScenarioInput,
} from "@/lib/tax/scenario";
import { STATE_TAX_TABLE_YEAR } from "@/lib/tax/types/tax-jurisdiction.types";
import { taxFigureErrorResponse } from "@/lib/tax/tax-error-response";

/**
 * Ceiling on scenarios per request.
 *
 * Each one is a full tax computation, so an unbounded array turns a single
 * authenticated request into arbitrary server work.
 */
const MAX_SCENARIOS = 20;

export const POST = withAuth(async (request: NextRequest, user: AuthedUser) => {
  let body: { scenarios?: ScenarioInput[]; base?: unknown };
  try {
    body = (await request.json()) as {
      scenarios?: ScenarioInput[];
      base?: unknown;
    };
  } catch {
    return NextResponse.json(
      { error: "Request body must be JSON" },
      { status: 400 },
    );
  }

  const scenarios = body?.scenarios;
  if (!Array.isArray(scenarios) || scenarios.length === 0) {
    return NextResponse.json(
      { error: "scenarios must be a non-empty array" },
      { status: 400 },
    );
  }
  if (scenarios.length > MAX_SCENARIOS) {
    return NextResponse.json(
      { error: `At most ${MAX_SCENARIOS} scenarios may be compared at once` },
      { status: 400 },
    );
  }

  // Validate ALL of them before computing any. Silently dropping an invalid
  // entry would compare a different set than the user asked about and still
  // present the winner as "best".
  for (const [index, scenario] of scenarios.entries()) {
    const invalid = validateScenario(scenario);
    if (invalid) {
      return NextResponse.json(
        { error: `scenarios[${index}]: ${invalid}` },
        { status: 400 },
      );
    }
  }

  let base: EnteredFigures | null = null;
  if (body.base !== undefined) {
    const parsed = parseEnteredFigures(body.base);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    base = parsed.figures;
  }

  try {
    const supabase = await createClient();
    const taxYear = new Date().getFullYear();
    const profile = base
      ? profileFromEnteredFigures(user.id, taxYear, base)
      : await fetchTaxProfile(user.id, taxYear);

    if (!profile) {
      return NextResponse.json(
        {
          error:
            "No tax profile found. Create a tax profile before comparing scenarios.",
        },
        { status: 409 },
      );
    }

    const calculator = new TaxBracketCalculator(taxYear);

    // Each scenario starts from the same base, never from the previous
    // scenario's output. Compounding them would rank a modest option as the
    // best available by crediting it with every earlier change too.
    const results = scenarios.map((scenario) =>
      runScenario(calculator, profile, scenario),
    );

    // Strict `<` keeps the FIRST of equally good scenarios, so a tie resolves
    // the same way on every identical request rather than by iteration
    // accident.
    const best = results.reduce((lowest, candidate) =>
      candidate.totalTax < lowest.totalTax ? candidate : lowest,
    );

    return NextResponse.json({
      success: true,
      data: {
        results,
        bestScenario: best.name,
        basedOn: base ? "entered" : "stored",
        taxYear,
        stateTaxTableYear: STATE_TAX_TABLE_YEAR,
      },
    });
  } catch (error) {
    if (error instanceof ScenarioLimitError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const figureError = taxFigureErrorResponse(error);
    if (figureError) return figureError;
    console.error("Tax scenario comparison failed:", error);
    return NextResponse.json(
      { error: "Failed to compare tax scenarios" },
      { status: 500 },
    );
  }
});
