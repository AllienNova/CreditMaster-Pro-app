/**
 * GET /api/credit-builder/progress
 *
 * It counted actions from a table that does not exist.
 */

import { withAuth } from "@/lib/auth/api-guard";
import { creditBuilderUnavailable } from "@/lib/credit-builder/unavailable";

export const GET = withAuth(async () =>
  creditBuilderUnavailable(
    "Fynvita does not track credit builder progress yet.",
  ),
);
