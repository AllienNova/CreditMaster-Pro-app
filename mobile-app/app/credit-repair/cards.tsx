import { Redirect } from "expo-router";

/** No card offers are listed here. The secured card screen checks one you have found. */
export default function CreditRepairCardsScreen() {
  return <Redirect href="/credit-builder/secured-card" />;
}
