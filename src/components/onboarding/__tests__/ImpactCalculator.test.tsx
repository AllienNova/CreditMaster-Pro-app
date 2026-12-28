/**
 * ImpactCalculator restates the ranges a user picked. It used to print a
 * point forecast ("+155", "26 points/month"); the tests that pinned those
 * figures are gone because no score gain can be promised.
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import { ImpactCalculator } from "../ImpactCalculator";

const base = {
  currentScore: "below_580",
  targetScore: "670_739",
  timeframe: "6_months",
  selectedGoals: [] as string[],
};

describe("ImpactCalculator", () => {
  it.each([
    ["no current range", { currentScore: "" }],
    ["an unknown current range", { currentScore: "unknown" }],
    ["no target range", { targetScore: "" }],
    ["a target below the current range", { currentScore: "800_plus" }],
    ["a target equal to the current range", { currentScore: "670_739" }],
  ])("renders nothing with %s", (_label, overrides) => {
    const { container } = render(
      <ImpactCalculator {...base} {...overrides} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("restates the user's own ranges and timeframe", () => {
    render(<ImpactCalculator {...base} />);
    expect(
      screen.getByText(
        /You're at Below 580 \(poor\) and aiming for 670-739 \(good\)\. You want to check in after 6 months\./,
      ),
    ).toBeInTheDocument();
  });

  it("leaves the timeframe out when none was picked", () => {
    render(<ImpactCalculator {...base} timeframe="" />);
    expect(screen.getByText(/aiming for 670-739/)).toBeInTheDocument();
    expect(screen.queryByText(/check in after/)).not.toBeInTheDocument();
  });

  it("promises no points, savings or duration", () => {
    const { container } = render(
      <ImpactCalculator
        {...base}
        targetScore="800_plus"
        timeframe="3_months"
        selectedGoals={["buy_home", "buy_car", "credit_cards"]}
      />,
    );
    expect(container).not.toHaveTextContent(/\+\d|points|\$\d|savings/i);
    expect(
      screen.getByText(/can't predict how much a score will change/i),
    ).toBeInTheDocument();
  });

  it("explains why credit matters for known goals, up to three", () => {
    render(
      <ImpactCalculator
        {...base}
        selectedGoals={[
          "buy_home",
          "credit_cards",
          "lower_rates",
          "build_credit",
          "remove_negatives",
        ]}
      />,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(
      screen.getByText("Mortgage rates can depend on your score"),
    ).toBeInTheDocument();
    expect(screen.getByText("and 2 more of your goals")).toBeInTheDocument();
  });

  it("leaves the goals section out when no goal relates to credit", () => {
    render(<ImpactCalculator {...base} selectedGoals={["budget_better"]} />);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.queryByText(/more of your goals/)).not.toBeInTheDocument();
  });
});
