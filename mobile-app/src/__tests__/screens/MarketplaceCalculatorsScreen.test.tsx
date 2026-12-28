/** marketplace/calculators. Empty until somebody types, then checked. */
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import CalculatorsScreen from "../../../app/marketplace/calculators";

const open = (name: string) =>
  fireEvent.press(screen.getByRole("radio", { name }));
const type = (label: string, value: string) =>
  fireEvent.changeText(screen.getByLabelText(label), value);
const fact = (label: string) => screen.getByLabelText(label);

beforeEach(() => {
  render(<CalculatorsScreen />);
});

it("opens with empty boxes and no result", () => {
  expect(screen.getByLabelText("Loan amount, in dollars").props.value).toBe("");
  expect(screen.getByText("Fill in every box to see the result.")).toBeTruthy();
  expect(screen.queryByText("Based on what you entered")).toBeNull();
  expect(screen.queryByText(/\$\d/)).toBeNull();
});

it("exposes which calculator is chosen", () => {
  open("Debt payoff");
  expect(
    screen.getByRole("radio", { name: "Debt payoff" }).props.accessibilityState
      .checked,
  ).toBe(true);
  expect(
    screen.getByRole("radio", { name: "Loan payment" }).props.accessibilityState
      .checked,
  ).toBe(false);
});

it("works out a loan, including at a zero rate", () => {
  type("Loan amount, in dollars", "$1,200");
  type("Yearly rate, in percent", "0");
  type("Length of loan, in months", "12");
  expect(screen.getByText("Based on what you entered")).toBeTruthy();
  expect(fact("Monthly payment: $100.00")).toBeTruthy();
  expect(fact("Total interest: $0.00")).toBeTruthy();
});

it("names the box that is wrong and shows no result", () => {
  type("Loan amount, in dollars", "lots");
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.getByText("Loan amount must be a number.")).toBeTruthy();
  expect(screen.queryByText("Based on what you entered")).toBeNull();
});

it("does not carry figures from one calculator to another", () => {
  type("Yearly rate, in percent", "9");
  open("Mortgage payment");
  expect(screen.getByLabelText("Yearly rate, in percent").props.value).toBe("");
});

it("works out a debt, and says when it is never paid off", () => {
  open("Debt payoff");
  type("Balance, in dollars", "1000");
  type("Yearly rate, in percent", "12");
  type("Monthly payment, in dollars", "510");
  expect(fact("Time to pay off: 2 months")).toBeTruthy();
  expect(fact("Total interest: $15.00")).toBeTruthy();
  type("Monthly payment, in dollars", "10");
  expect(screen.getByText(/never be paid off/)).toBeTruthy();
  type("Yearly rate, in percent", "0");
  type("Monthly payment, in dollars", "0.01");
  expect(screen.getByText(/more than 100 years/)).toBeTruthy();
});

it("works out utilization without grading the person", () => {
  open("Credit utilization");
  type("Total card balances, in dollars", "500");
  type("Total credit limits, in dollars", "0");
  expect(screen.getByText(/must be more than 0/)).toBeTruthy();
  type("Total credit limits, in dollars", "1000");
  expect(fact("Utilization: 50.0%")).toBeTruthy();
  expect(fact("To get to 30%, pay down: $200.00")).toBeTruthy();
  type("Total card balances, in dollars", "100");
  expect(screen.queryByText(/pay down/)).toBeNull();
  expect(screen.queryByText(/excellent|good|poor/i)).toBeNull();
  expect(
    screen.getByRole("link", { name: /Read the CFPB guidance/ }),
  ).toBeTruthy();
});

it("works out a mortgage on the price less the down payment", () => {
  open("Mortgage payment");
  type("Home price, in dollars", "250000");
  type("Down payment, in dollars", "50000");
  type("Yearly rate, in percent", "6");
  type("Length of loan, in years", "30");
  expect(fact("Amount borrowed: $200,000.00")).toBeTruthy();
  expect(fact("Monthly payment: $1,199.10")).toBeTruthy();
  type("Down payment, in dollars", "250000");
  expect(screen.getByText(/there is no loan to work out/)).toBeTruthy();
});

it("works out a savings goal", () => {
  open("Savings goal");
  type("Goal, in dollars", "1000");
  type("Saved so far, in dollars", "100");
  type("Saved each month, in dollars", "300");
  expect(fact("Left to save: $900.00")).toBeTruthy();
  expect(fact("Time to reach it: 3 months")).toBeTruthy();
  type("Saved each month, in dollars", "0");
  expect(screen.getByText(/the goal is not reached/)).toBeTruthy();
  type("Saved so far, in dollars", "1000");
  expect(fact("Time to reach it: Already there")).toBeTruthy();
});
