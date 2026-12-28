/** Each tool computes only from what is typed. None shows a readiness score. */

import { fireEvent, render, screen } from "@testing-library/react";
import PersonaFeaturesPage from "@/app/persona-features/page";
import MortgageReadinessScore from "../MortgageReadinessScore";
import PSLFTracker from "../PSLFTracker";

const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("Home purchase plan", () => {
  it("starts blank, with no score", () => {
    render(<MortgageReadinessScore />);
    for (const input of screen.getAllByRole("spinbutton")) {
      expect(input).toHaveValue(null);
    }
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText(/680/)).toBeNull();
  });

  it("works out the down payment share and the debt ratio", () => {
    render(<MortgageReadinessScore />);
    type(/home price/i, "300000");
    type(/^down payment/i, "45000");
    type(/income before tax/i, "8000");
    type(/monthly debt payments/i, "500");
    type(/expected monthly mortgage/i, "1900");

    expect(screen.getByText("15%")).toBeInTheDocument();
    expect(screen.getByText("You would borrow $255,000.")).toBeInTheDocument();
    expect(screen.getByText("30%")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      /based on what you entered/i,
    );
  });

  it("rejects a down payment above the price", () => {
    render(<MortgageReadinessScore />);
    type(/home price/i, "100");
    type(/^down payment/i, "200");
    expect(screen.getByRole("alert")).toHaveTextContent(/more than the home price/);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("Loan forgiveness count", () => {
  it.each([
    ["20", "100 qualifying payments to go"],
    ["119", "1 qualifying payment to go"],
    ["130", "That is enough qualifying payments to apply."],
  ])("turns %s payments into '%s'", (made, text) => {
    render(<PSLFTracker />);
    expect(screen.queryByRole("status")).toBeNull();
    type(/payments made/i, made);
    expect(screen.getByRole("status")).toHaveTextContent(text);
  });

  it("asks for a whole number", () => {
    render(<PSLFTracker />);
    type(/payments made/i, "2.5");
    expect(screen.getByRole("alert")).toHaveTextContent(/whole number/);
  });
});

describe("Planning tools page", () => {
  it("has one h1 and three tools", () => {
    render(<PersonaFeaturesPage />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(3);
    expect(
      screen.getByRole("link", { name: "Open the simulator" }),
    ).toHaveAttribute("href", "/credit-builder/score-simulator");
  });
});
