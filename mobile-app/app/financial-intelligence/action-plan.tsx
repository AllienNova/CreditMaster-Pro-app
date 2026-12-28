import { Redirect } from "expo-router";

/** The plan here was invented. Real recommendations are at /coach/recommendations. */
export default function ActionPlanRedirect() {
  return <Redirect href="/coach/recommendations" />;
}
