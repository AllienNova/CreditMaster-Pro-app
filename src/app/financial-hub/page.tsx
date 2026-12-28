import type { Metadata } from "next";
import ProductPage from "@/components/landing/ProductPage";

export const metadata: Metadata = {
  title: "Money | Fynvita",
  description:
    "Track spending, set budgets, keep an eye on bills and plan how to pay down debt.",
};

const tools = [
  {
    title: "Budgets",
    body: "Set a limit for each category and see how much is left this month.",
  },
  {
    title: "Spending",
    body: "Transactions from your linked accounts, sorted by category, with a view over time.",
  },
  {
    title: "Goals",
    body: "Name what you are saving for, set an amount and a date, and track what you have put aside.",
  },
  {
    title: "Bills",
    body: "Keep recurring bills and their due dates in one list.",
  },
  {
    title: "Cash flow",
    body: "See money in against money out, and what that leaves.",
  },
  {
    title: "Debt payoff",
    body: "Compare paying the highest rate first with paying the smallest balance first.",
  },
];

const steps = [
  {
    title: "Link an account",
    body: "Bank connections are read-only. You can also add accounts by hand.",
  },
  {
    title: "Check the picture",
    body: "Look over your balances and categories, and correct anything that is off.",
  },
  {
    title: "Pick one thing",
    body: "Set a budget, a goal or a payoff plan, and come back to see how it is going.",
  },
];

const limits = [
  "Fynvita can read linked accounts but cannot move your money or pay a bill.",
  "Balances are as recent as the last sync with your bank, so they can lag behind.",
  "Projections use your past activity or the numbers you enter. They are estimates.",
];

export default function FinancialHubPage() {
  return (
    <ProductPage
      area="Money"
      headline="See where your money goes, then decide where it should."
      intro="Spending, budgets, bills, goals and debt in one place, built from the accounts you choose to link."
      toolsHeading="Money tools"
      tools={tools}
      stepsHeading="How it works"
      steps={steps}
      limits={limits}
      closing="Start with one account and one goal."
    />
  );
}
