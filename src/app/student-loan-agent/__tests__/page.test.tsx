import { fireEvent, render, screen } from "@testing-library/react";
import StudentLoanGuidePage from "../page";

describe("Student loan guide", () => {
  it("asks about default before showing any option", () => {
    render(<StudentLoanGuidePage />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("group", { name: /federal loans in default/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText("What you can do")).not.toBeInTheDocument();
  });

  it.each([
    ["Yes, in default", "Rehabilitate the loan"],
    ["No", "Compare repayment plans"],
    ["I am not sure", "Look up your loan status"],
  ])("answers '%s' with '%s'", (answer, option) => {
    render(<StudentLoanGuidePage />);

    const button = screen.getByRole("button", { name: answer });
    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: option })).toBeInTheDocument();
  });

  it("says it has no link to federal loan records", () => {
    render(<StudentLoanGuidePage />);

    expect(
      screen.getByText(/not\s+connected to federal loan records/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/NSLDS|Federal Integration/)).toBeNull();
  });
});
