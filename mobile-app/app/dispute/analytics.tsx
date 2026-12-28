import { Redirect } from "expo-router";

/** The dispute numbers are worked out in one place, /analytics/disputes. */
export default function DisputeAnalyticsRedirect() {
  return <Redirect href="/analytics/disputes" />;
}
