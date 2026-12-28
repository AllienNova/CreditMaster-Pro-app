/**
 * GET /api/credit-builder/score
 *
 * It read columns credit_scores does not have, so every member got one score.
 */

import { withAuth } from "@/lib/auth/api-guard";
import { creditBuilderUnavailable } from "@/lib/credit-builder/unavailable";

export const GET = withAuth(async () =>
  creditBuilderUnavailable(
    "Fynvita does not work out a credit builder score.",
  ),
);
