/**
 * General steps for building credit. Everyone gets the same list: nothing here
 * is worked out from the member, so it carries no point estimate or timeline.
 */

export interface CreditStep {
  id: string;
  category: "payment" | "utilization" | "age" | "mix";
  title: string;
  description: string;
}

export const GENERAL_CREDIT_STEPS: readonly CreditStep[] = [
  {
    id: "autopay",
    category: "payment",
    title: "Set up autopay",
    description:
      "Pay at least the minimum on every account automatically, so a due date is never missed.",
  },
  {
    id: "pay-down-highest",
    category: "utilization",
    title: "Pay down the card closest to its limit",
    description:
      "Using less of your limit can help. Many people aim for under 30% on each card.",
  },
  {
    id: "keep-oldest-open",
    category: "age",
    title: "Think before closing your oldest card",
    description:
      "An older account adds length to your history. Weigh that against any annual fee.",
  },
  {
    id: "builder-loan",
    category: "mix",
    title: "Compare a credit builder loan",
    description:
      "It adds a loan with regular payments. Check the total cost first, and only take one you can afford.",
  },
];
