/**
 * GET /api/credit-builder/secured-cards
 *
 * It listed real cards with undated, unsourced terms.
 */

import { withAuth } from "@/lib/auth/api-guard";
import { creditBuilderUnavailable } from "@/lib/credit-builder/unavailable";

export const GET = withAuth(async () =>
  creditBuilderUnavailable(
    "Fynvita has no live source of secured card terms.",
  ),
);
