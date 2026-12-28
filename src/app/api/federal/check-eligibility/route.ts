/**
 * Federal student aid eligibility checks: not available. Never reads the request body, so
 * a Social Security number sent by an old client goes nowhere.
 */

import { withPermission } from "@/lib/auth/api-guard";
import { federalProgramsUnavailable } from "@/lib/federal-programs-unavailable";

const notAvailable = async () =>
  federalProgramsUnavailable("Nothing was checked.");

export const GET = withPermission(
  "federal_programs:check_eligibility",
  notAvailable,
);
export const POST = withPermission(
  "federal_programs:check_eligibility",
  notAvailable,
);
