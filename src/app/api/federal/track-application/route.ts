/**
 * Federal student aid application tracking: not available. Never reads the request body, so
 * a Social Security number sent by an old client goes nowhere.
 */

import { withPermission } from "@/lib/auth/api-guard";
import { federalProgramsUnavailable } from "@/lib/federal-programs-unavailable";

const notAvailable = async () =>
  federalProgramsUnavailable("No application status was looked up.");

export const GET = withPermission(
  "federal_programs:track_application",
  notAvailable,
);
export const POST = withPermission(
  "federal_programs:track_application",
  notAvailable,
);
