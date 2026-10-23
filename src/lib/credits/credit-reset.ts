import { supabaseAdmin } from "@/lib/supabase/server";
import { TIER_CREDITS } from "./credit-costs";
import { creditService } from "./credit-service";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabaseAdmin as any;

export async function resetCreditsForTier(
  userId: string,
  tier: string,
  periodKey: string,
): Promise<{ newBalance: number; alreadyApplied: boolean }> {
  const baseTierCredits = TIER_CREDITS[tier] ?? TIER_CREDITS["free"];

  // Sum credits from active addon subscriptions
  const { data: addons, error } = await db
    .from("addon_subscriptions")
    .select("credits_per_period")
    .eq("user_id", userId)
    .in("status", ["active", "trialing"]);

  // The reset applies once per invoice. Renewing from a lookup that failed
  // would make the understated allowance permanent: the redelivery finds the
  // invoice applied and changes nothing. Throw, and Stripe retries.
  if (error) {
    throw new Error(`Failed to read add-on subscriptions: ${error.message}`);
  }

  const addonCredits = (addons ?? []).reduce(
    (sum: number, row: { credits_per_period: number }) =>
      sum + row.credits_per_period,
    0,
  );

  const totalCredits = baseTierCredits + addonCredits;

  return creditService.resetMonthlyAllowance(userId, totalCredits, periodKey);
}
