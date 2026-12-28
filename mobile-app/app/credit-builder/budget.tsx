import { Redirect } from "expo-router";

/** Budgets live on the budgets screen, which holds the person's own figures. */
export default function CreditBuilderBudgetScreen() {
  return <Redirect href="/financial/budgets" />;
}
