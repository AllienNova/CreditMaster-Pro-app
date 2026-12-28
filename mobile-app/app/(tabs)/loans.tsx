/**
 * The student loans screen is the one that reads the user's own loans. This
 * route showed three sample loans to everyone.
 */

import { Redirect } from "expo-router";

export default function LoansTab() {
  return <Redirect href="/student-loans" />;
}
