import { Redirect } from "expo-router";

/** Spending insights from real transactions are at /insights/spending. */
export default function SpendingInsightsRedirect() {
  return <Redirect href="/insights/spending" />;
}
