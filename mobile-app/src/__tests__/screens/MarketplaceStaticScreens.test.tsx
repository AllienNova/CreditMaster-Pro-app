/**
 * Screens with no list to read. They used to hold real card and lender names
 * with rates, approval odds and Apply buttons typed into the file.
 */
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import AnalysisScreen from "../../../app/marketplace/analysis";
import ConsolidationScreen from "../../../app/marketplace/consolidation";
import SecuredCardsScreen from "../../../app/marketplace/secured-cards";
import CreditCardsScreen from "../../../app/recommendations/credit-cards";
import LoansScreen from "../../../app/recommendations/loans";

const SCREENS = [
  ["analysis", AnalysisScreen, "Credit Analysis", /cannot read a credit report/],
  ["consolidation", ConsolidationScreen, "Debt Consolidation", /No consolidation offers/],
  ["secured cards", SecuredCardsScreen, "Secured Cards", /No secured cards to compare/],
  ["credit cards", CreditCardsScreen, "Credit Cards", /No card offers to show/],
  ["loans", LoansScreen, "Loans", /No loan offers to show/],
] as const;

describe.each(SCREENS)("%s", (_name, Screen, title, says) => {
  it("says what it does not have, and makes no offer", () => {
    render(<Screen />);
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByTestId("screen-header-back")).toBeTruthy();
    expect(screen.getByText(says)).toBeTruthy();
    for (const claim of [/\d%/, /\$\d/, /pre-?qualified/i, /odds/i, /apply now/i])
      expect(screen.queryByText(claim)).toBeNull();
  });
});

it.each([
  [AnalysisScreen, /Draft a dispute letter/, "/dispute/create"],
  [ConsolidationScreen, /Compare payoff costs/, "/marketplace/calculators"],
  [CreditCardsScreen, /Read about secured cards/, "/marketplace/secured-cards"],
  [LoansScreen, /Work out a loan quote/, "/marketplace/calculators"],
  [LoansScreen, /Student loans/, "/student-loans"],
] as const)("leads somewhere real", (Screen, name, href) => {
  render(<Screen />);
  fireEvent.press(screen.getByRole("link", { name }));
  expect(router.push).toHaveBeenCalledWith(href);
});
