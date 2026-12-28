import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import LoanCard from "../LoanCard";

const loan = {
  loan_id: "DL-1",
  loan_type: "direct_subsidized",
  servicer_name: "Example Servicing",
  current_balance: 12500,
  interest_rate: 4.99,
  loan_status: "in_repayment",
  disbursement_date: "2021-09-01T00:00:00+00:00",
};

describe("LoanCard", () => {
  it("shows the day the loan was paid out, not the evening before", () => {
    render(<LoanCard loan={loan} onCreateDispute={jest.fn()} />);
    expect(screen.getByText("Sep 1, 2021")).toBeInTheDocument();
    expect(screen.getByText("Direct Subsidized")).toBeInTheDocument();
    expect(screen.getByText("$12,500.00")).toBeInTheDocument();
  });

  it("prints no made-up date when none is recorded", () => {
    render(<LoanCard loan={{ ...loan, disbursement_date: null }} onCreateDispute={jest.fn()} />);
    expect(screen.getByText("Not recorded")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/invalid date|19(69|70)/i);
  });

  it.each([
    ["in_repayment", "green"],
    ["default", "red"],
    ["forbearance", "yellow"],
    ["paid_in_full", "emerald"],
    ["unknown", "gray"],
  ])("marks %s in %s", (loan_status, colour) => {
    render(<LoanCard loan={{ ...loan, loan_status }} onCreateDispute={jest.fn()} />);
    const label = loan_status.replace(/_/g, " ");
    expect(screen.getByText(new RegExp(`^${label}$`, "i"))).toHaveClass(`bg-${colour}-100`);
  });

  it("starts a dispute for this loan and opens its details", () => {
    const onCreateDispute = jest.fn();
    render(<LoanCard loan={loan} onCreateDispute={onCreateDispute} />);
    fireEvent.click(screen.getByRole("button", { name: "Create dispute" }));
    expect(onCreateDispute).toHaveBeenCalledWith("DL-1");

    expect(screen.queryByText("DL-1")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show loan details" }));
    expect(screen.getByText("DL-1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide loan details" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });
});
