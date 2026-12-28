import { Redirect } from "expo-router";

/** Fynvita cannot decide who qualifies. The guide links to the official checks. */
export default function StudentLoanEligibilityScreen() {
  return <Redirect href="/loans/programs" />;
}
