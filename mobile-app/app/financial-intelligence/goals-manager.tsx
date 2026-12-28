import { Redirect } from "expo-router";

/** The user's saved goals are at /financial/goals. */
export default function GoalsManagerRedirect() {
  return <Redirect href="/financial/goals" />;
}
