import { Redirect } from "expo-router";

/**
 * This screen listed plans that don't exist (Basic $29 / Premium $79 /
 * Enterprise $199) and its Upgrade and Cancel buttons were TODO no-ops — the
 * Profile tab's main upgrade button led to a dead end. The working paywall
 * (real plans from the API, Stripe checkout, cancellation) is
 * /billing/subscription.
 */
export default function ProfileSubscriptionRedirect() {
  return <Redirect href="/billing/subscription" />;
}
