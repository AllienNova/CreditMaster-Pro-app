import { NextResponse } from "next/server";
import {
  TaxFigureUnavailableError,
  UnsupportedTaxYearError,
} from "@/lib/tax/federal-tax-figures";

/**
 * A 400 naming the problem when `error` means "no published figure for that
 * year", or null for anything else. The message is written for the person
 * reading the screen, so it is returned as it is.
 */
export function taxFigureErrorResponse(error: unknown): NextResponse | null {
  if (
    error instanceof UnsupportedTaxYearError ||
    error instanceof TaxFigureUnavailableError
  ) {
    return NextResponse.json(
      { error: error.message, message: error.message },
      { status: 400 },
    );
  }
  return null;
}
