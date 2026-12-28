import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { AccountRows } from "../AccountRows";

it("says when there is nothing to list", () => {
  render(<AccountRows title="Savings" accounts={[]} emptyText="None linked" />);
  expect(screen.getByRole("heading", { name: "Savings" })).toBeInTheDocument();
  expect(screen.getByText("None linked")).toBeInTheDocument();
  expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
});
