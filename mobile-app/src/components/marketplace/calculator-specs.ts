/** The five calculators: what each one asks for and how it is worked out. */
import type { CalculatorSpec } from "./Calculator";
import {
  formatMoney,
  formatMonths,
  monthlyPayment,
  monthsToSave,
  payOff,
} from "./loan-math";

export type CalculatorId =
  | "loan"
  | "debt"
  | "utilization"
  | "mortgage"
  | "savings";

const RATE = { label: "Yearly rate", unit: "percent", max: 100 };
const MONEY = { unit: "dollars", max: 1_000_000_000 };

function loanFacts(principal: number, rate: number, months: number) {
  const payment = monthlyPayment(principal, rate, months);
  const total = payment * months;
  return [
    { label: "Monthly payment", value: formatMoney(payment) },
    {
      label: "Total interest",
      value: formatMoney(Math.max(0, total - principal)),
    },
    { label: "Total paid", value: formatMoney(total) },
  ];
}

export const CALCULATORS: Record<CalculatorId, CalculatorSpec> = {
  loan: {
    title: "Loan payment",
    note: "Fees are not included. Add any the lender quotes you.",
    fields: [
      { id: "amount", label: "Loan amount", above: 0, ...MONEY },
      { id: "rate", ...RATE },
      {
        id: "months",
        label: "Length of loan",
        unit: "months",
        above: 0,
        max: 600,
        whole: true,
      },
    ],
    work: ({ amount, rate, months }) => ({
      facts: loanFacts(amount, rate, months),
    }),
  },

  debt: {
    title: "Debt payoff",
    note: "This assumes you add no new charges and the rate does not change.",
    fields: [
      { id: "balance", label: "Balance", above: 0, ...MONEY },
      { id: "rate", ...RATE },
      { id: "payment", label: "Monthly payment", above: 0, ...MONEY },
    ],
    work: ({ balance, rate, payment }) => {
      const result = payOff(balance, rate, payment);
      if (result.kind === "never") {
        return {
          problem:
            "That payment does not cover the monthly interest, so the balance would never be paid off. Try a higher payment.",
        };
      }
      if (result.kind === "too-long") {
        return {
          problem:
            "At that payment it would take more than 100 years. Try a higher payment.",
        };
      }
      return {
        facts: [
          { label: "Time to pay off", value: formatMonths(result.months) },
          { label: "Total interest", value: formatMoney(result.interest) },
          {
            label: "Total paid",
            value: formatMoney(balance + result.interest),
          },
        ],
      };
    },
  },

  utilization: {
    title: "Credit utilization",
    fields: [
      { id: "balance", label: "Total card balances", ...MONEY },
      { id: "limit", label: "Total credit limits", above: 0, ...MONEY },
    ],
    work: ({ balance, limit }) => {
      const over = balance - limit * 0.3;
      return {
        facts: [
          {
            label: "Utilization",
            value: `${((balance / limit) * 100).toFixed(1)}%`,
          },
          ...(over > 0
            ? [{ label: "To get to 30%, pay down", value: formatMoney(over) }]
            : []),
        ],
        note: "The CFPB says many experts recommend using less than 30 percent of your total credit limit. This does not predict your score.",
      };
    },
  },

  mortgage: {
    title: "Mortgage payment",
    note: "Principal and interest only. Property tax, insurance and fees are not included.",
    fields: [
      { id: "price", label: "Home price", above: 0, ...MONEY },
      { id: "down", label: "Down payment", ...MONEY },
      { id: "rate", ...RATE },
      {
        id: "years",
        label: "Length of loan",
        unit: "years",
        above: 0,
        max: 50,
        whole: true,
      },
    ],
    work: ({ price, down, rate, years }) =>
      down >= price
        ? {
            problem:
              "The down payment covers the whole price, so there is no loan to work out.",
          }
        : {
            facts: [
              { label: "Amount borrowed", value: formatMoney(price - down) },
              ...loanFacts(price - down, rate, years * 12),
            ],
          },
  },

  savings: {
    title: "Savings goal",
    note: "Interest on your savings is not included.",
    fields: [
      { id: "goal", label: "Goal", above: 0, ...MONEY },
      { id: "saved", label: "Saved so far", ...MONEY },
      { id: "perMonth", label: "Saved each month", ...MONEY },
    ],
    work: ({ goal, saved, perMonth }) => {
      const months = monthsToSave(goal, saved, perMonth);
      if (months === null) {
        return {
          problem: "With nothing saved each month, the goal is not reached.",
        };
      }
      return {
        facts: [
          {
            label: "Left to save",
            value: formatMoney(Math.max(0, goal - saved)),
          },
          {
            label: "Time to reach it",
            value: months === 0 ? "Already there" : formatMonths(months),
          },
        ],
      };
    },
  },
};
