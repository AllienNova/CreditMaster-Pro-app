/** Federal program applications and their status: not available. */

import { withAuth } from "@/lib/auth/api-guard";
import { federalProgramsUnavailable } from "@/lib/federal-programs-unavailable";

export const POST = withAuth(async () =>
  federalProgramsUnavailable("Nothing was submitted."),
);
export const GET = withAuth(async () =>
  federalProgramsUnavailable("No application status was looked up."),
);
