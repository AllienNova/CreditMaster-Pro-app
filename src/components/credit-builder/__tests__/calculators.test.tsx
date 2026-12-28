/** The calculators only work on what the reader types. Nothing is prefilled. */

import { fireEvent, render, screen } from "@testing-library/react";
import AuthorizedUserChecklist from "../AuthorizedUserChecklist";
import LoanCostCalculator from "../LoanCostCalculator";
import { PayoffResults } from "../PayoffResults";
import SecuredCardCalculator from "../SecuredCardCalculator";

const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const expectBlank = () => {
  for (const input of screen.getAllByRole("spinbutton")) {
    expect(input).toHaveValue(null);
  }
};

describe("LoanCostCalculator", () => {
  it("starts blank and shows no result", () => {
    render(<LoanCostCalculator />);
    expectBlank();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("adds payments and fees and takes off what comes back", () => {
    render(<LoanCostCalculator />);
    type(/monthly payment/i, "50");
    type(/number of months/i, "12");
    type(/total fees/i, "15");
    type(/get back/i, "560");

    expect(screen.getByRole("status")).toHaveTextContent(
      "This loan would cost you $55.",
    );
    expect(screen.getByRole("status")).toHaveTextContent("pay $615 in all");
  });

  it("asks for a check when the figures cannot be right", () => {
    render(<LoanCostCalculator />);
    type(/monthly payment/i, "10");
    type(/number of months/i, "10");
    type(/get back/i, "500");
    expect(screen.getByRole("status")).toHaveTextContent("Check the figures");
  });
});

describe("SecuredCardCalculator", () => {
  it("starts blank", () => {
    render(<SecuredCardCalculator />);
    expectBlank();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("works out the starting cost and the share of the limit used", () => {
    render(<SecuredCardCalculator />);
    type(/deposit/i, "200");
    type(/annual fee/i, "35");
    type(/credit limit/i, "200");
    type(/charge each month/i, "50");

    expect(screen.getByRole("status")).toHaveTextContent("You would need $235");
    expect(screen.getByRole("status")).toHaveTextContent("25% of the limit");
  });
});

describe("AuthorizedUserChecklist", () => {
  it("counts ticks and lets them be undone", () => {
    render(<AuthorizedUserChecklist />);
    const box = screen.getByRole("checkbox", { name: /no late payments/i });

    fireEvent.click(box);
    expect(screen.getByRole("status")).toHaveTextContent("1 of 5 confirmed");
    fireEvent.click(box);
    expect(screen.getByRole("status")).toHaveTextContent("0 of 5 confirmed");
  });
});

describe("PayoffResults", () => {
  const debts = [
    { id: "a", name: "Card", type: "credit_card", balance: 2000, minimumPayment: 40, apr: 0 },
  ];

  it("asks for a budget first", () => {
    render(<PayoffResults debts={debts} budget={null} />);
    expect(screen.getByText("Enter a monthly budget")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("names the minimum when the budget is too low", () => {
    render(<PayoffResults debts={debts} budget={10} />);
    expect(screen.getByText(/add up to \$40 a\s+month/)).toBeInTheDocument();
  });

  it("previews the first year of a longer plan", () => {
    render(<PayoffResults debts={debts} budget={100} detail="snowball" />);
    expect(screen.getAllByText("1 year 8 months")).toHaveLength(3);
    expect(
      screen.getByText("Showing the first 12 of 20 months."),
    ).toBeInTheDocument();
    for (const name of ["Payoff order comparison", "Monthly payments"]) {
      expect(screen.getByRole("region", { name })).toHaveAttribute("tabindex", "0");
    }
  });

  it("says when a debt would not clear", () => {
    render(
      <PayoffResults debts={[{ ...debts[0], apr: 90 }]} budget={100} detail="avalanche" />,
    );
    expect(screen.getAllByText("Does not clear")).toHaveLength(3);
    expect(screen.queryByText("Month by month")).toBeNull();
  });
});
