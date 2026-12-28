import { render, screen } from "@testing-library/react";
import HealthScoreCard from "../HealthScoreCard";

describe("HealthScoreCard", () => {
  it("shows the score and says it is not a credit score", () => {
    render(<HealthScoreCard score={72} trend="improving" />);

    expect(screen.getByText("72/100")).toBeInTheDocument();
    expect(screen.getByText("Up over the last two weeks")).toBeInTheDocument();
    expect(screen.getByText(/not a credit score/)).toBeInTheDocument();
  });

  it("claims no trend when the service reports stable", () => {
    render(<HealthScoreCard score={72} trend="stable" />);

    expect(screen.queryByText(/last two weeks/)).not.toBeInTheDocument();
  });

  it("shows no number when there is no score", () => {
    render(<HealthScoreCard score={null} trend="stable" />);

    expect(screen.getByText(/Not enough data yet/)).toBeInTheDocument();
    expect(screen.queryByText(/\/100/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Link an account" }),
    ).toHaveAttribute("href", "/financial/accounts");
  });
});
