/**
 * GET /api/credit-builder/loans
 *
 * It listed real lenders with undated, unsourced terms.
 */

import { withAuth } from "@/lib/auth/api-guard";
import { creditBuilderUnavailable } from "@/lib/credit-builder/unavailable";

export const GET = withAuth(async () =>
  creditBuilderUnavailable(
    "Fynvita has no live source of credit builder loan terms.",
  ),
);
