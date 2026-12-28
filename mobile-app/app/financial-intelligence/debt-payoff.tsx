import { Redirect } from "expo-router";

/** The real payoff planner is at /financial/debt. */
export default function DebtPayoffRedirect() {
  return <Redirect href="/financial/debt" />;
}
