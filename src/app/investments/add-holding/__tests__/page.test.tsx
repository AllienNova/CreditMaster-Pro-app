import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined }),
}));

import AddHoldingPage from "../page";

describe("Add holding", () => {
  it("labels every field and says what an empty date means", () => {
    render(<AddHoldingPage />);
    for (const label of [
      /^Symbol/,
      "Company/Asset Name",
      /Number of Shares/,
      /Cost per Share/,
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByLabelText("Purchase Date")).toHaveAccessibleDescription(
      /today/i,
    );

    const etfs = screen.getByRole("button", { name: "ETFs" });
    fireEvent.click(etfs);
    expect(etfs).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Stocks" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("announces what is missing", () => {
    const { container } = render(<AddHoldingPage />);
    fireEvent.submit(container.querySelector("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Please enter a stock symbol",
    );
  });
});
