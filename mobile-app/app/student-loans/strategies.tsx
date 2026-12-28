import { Redirect } from "expo-router";

/** No plan comparison exists: Fynvita is not connected to federal student aid. */
export default function StudentLoanStrategiesScreen() {
  return <Redirect href="/loans/programs" />;
}
