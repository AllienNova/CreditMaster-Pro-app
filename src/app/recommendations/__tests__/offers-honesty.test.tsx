/**
 * No lender or card issuer is connected, so neither page may show an offer, a
 * match score or an application button.
 */
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

import CreditCardRecommendationsPage from "../credit-cards/page";
import LoanRecommendationsPage from "../loans/page";

const INVENTED =
  /pre-?qualified|\d+% match|match score|apply now|Cash Rewards|\d+(\.\d+)?% APR/i;

describe.each([
  ["loans", LoanRecommendationsPage, "/marketplace/loans"],
  ["credit cards", CreditCardRecommendationsPage, "/credit-builder/secured-card"],
])("%s recommendations", (_name, Page, nextStep) => {
  it("shows no invented offer and says nobody is connected", () => {
    const { container } = render(<Page />);

    expect(container).not.toHaveTextContent(INVENTED);
    expect(container).toHaveTextContent(/Fynvita is not connected to any/);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("has one h1 and a next step that exists", () => {
    const { container } = render(<Page />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(container.querySelector(`a[href="${nextStep}"]`)).not.toBeNull();
  });
});
