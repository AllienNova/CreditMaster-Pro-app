/**
 * Student loan repayment strategy.
 *
 * A language model used to supply the monthly payment, total cost and
 * forgiveness amount, with nothing checking them. Repayment and forgiveness
 * rules need a verified calculator, so this answers 501 until one exists.
 */

import { withAuth } from "@/lib/auth/api-guard";
import { federalProgramsUnavailable } from "@/lib/federal-programs-unavailable";

const unavailable = async () =>
  federalProgramsUnavailable("No repayment plan was compared.");

export const GET = withAuth(unavailable);
export const POST = withAuth(unavailable);
