import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import fs from "fs";
import path from "path";
import { usePathname } from "next/navigation";
import MarketplaceLayout from "../layout";
import MarketplacePage from "../page";
import AnalysisPage from "../analysis/page";
import AutoInsurancePage from "../auto-insurance/page";
import AutoLoansPage from "../auto-loans/page";
import BuilderLoansPage from "../loans/page";
import CalculatorsPage from "../calculators/page";
import { MARKETPLACE_SECTIONS } from "@/components/marketplace/sections";
import {
  formatMonths,
  monthlyPayment,
  monthsToSave,
  payOff,
} from "@/components/marketplace/loan-math";

jest.mock("next/navigation", () => ({ usePathname: jest.fn() }));

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const figure = (label: string) =>
  screen.getByText(label).nextSibling?.textContent;

describe("marketplace layout", () => {
  it("adds a labelled nav and no second heading or landmark", () => {
    (usePathname as jest.Mock).mockReturnValue("/marketplace/loans");
    render(
      <MarketplaceLayout>
        <p>body</p>
      </MarketplaceLayout>,
    );
    expect(
      screen.getByRole("navigation", { name: "Marketplace sections" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Builder loans" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Overview" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("links only to pages that exist", () => {
    for (const { href } of MARKETPLACE_SECTIONS) {
      expect(
        fs.existsSync(path.join(process.cwd(), "src/app", href, "page.tsx")),
      ).toBe(true);
    }
  });
});

describe("no page invents an offer or a standing", () => {
  it.each([
    ["overview", MarketplacePage],
    ["analysis", AnalysisPage],
    ["auto insurance", AutoInsurancePage],
    ["auto loans", AutoLoansPage],
    ["builder loans", BuilderLoansPage],
    ["calculators", CalculatorsPage],
  ])("%s", (_name, Page) => {
    const { container } = render(<Page />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(container).not.toHaveTextContent(
      /vetted|trusted|boost|GEICO|State Farm|MoneyLion|Kikoff|Highest Rated|Lowest Rate|Apply Now|odds/i,
    );
  });

  it("does not ask for a report it cannot read", () => {
    const { container } = render(<AnalysisPage />);
    expect(container.querySelector("input")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Draft a dispute letter" }),
    ).toHaveAttribute("href", "/disputes/new");
  });
});

describe("calculators", () => {
  it("works out a loan, including a zero rate", () => {
    render(<CalculatorsPage />);
    type("Loan amount ($)", "1200");
    type("Interest rate (%)", "0");
    type("Term (months)", "12");
    expect(figure("Monthly payment")).toBe("$100.00");
    expect(figure("Total interest")).toBe("$0.00");
  });

  it("says when a payment never clears the debt", async () => {
    render(<CalculatorsPage />);
    await userEvent.click(screen.getByRole("button", { name: "Debt payoff" }));
    expect(figure("Time to pay off")).toBe("2 years 8 months");
    type("Monthly payment ($)", "50");
    expect(screen.getByRole("status")).toHaveTextContent(/never be paid off/);
  });

  it("works out utilization, and asks for a limit when there is none", async () => {
    render(<CalculatorsPage />);
    await userEvent.click(screen.getByRole("button", { name: "Utilization" }));
    expect(screen.getByText("30.0%")).toBeInTheDocument();
    type("Credit limit ($)", "0");
    expect(screen.getByRole("status")).toHaveTextContent(/Enter a credit limit/);
  });

  it("gives savings its own calculator, not the debt one", async () => {
    render(<CalculatorsPage />);
    await userEvent.click(screen.getByRole("button", { name: "Savings goal" }));
    expect(figure("Time to reach it")).toBe("1 year 6 months");
    type("Added each month ($)", "0");
    expect(screen.getByRole("status")).toHaveTextContent(/monthly amount/);
    type("Saved so far ($)", "9000");
    expect(figure("Time to reach it")).toBe("Already there");
  });

  it("starts the mortgage at 360 months and names what it leaves out", async () => {
    render(<CalculatorsPage />);
    const button = screen.getByRole("button", { name: "Mortgage" });
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Term (months)")).toHaveValue(360);
    expect(screen.getByText(/Property tax, insurance/)).toBeInTheDocument();
  });
});

describe("loan pages use only what was entered", () => {
  it("builder loan", () => {
    render(<BuilderLoansPage />);
    type("Loan amount ($)", "600");
    type("APR (%)", "0");
    type("Term (months)", "6");
    expect(figure("Monthly payment")).toBe("$100.00");
  });

  it("auto loan", () => {
    render(<AutoLoansPage />);
    type("Vehicle price ($)", "41000");
    type("Down payment ($)", "5000");
    type("APR you were quoted (%)", "0");
    expect(screen.getByRole("row", { name: /36 months/ })).toHaveTextContent(
      "$1,000.00",
    );
    type("Monthly income before tax ($)", "5000");
    type("Monthly debt payments ($)", "800");
    expect(figure("Room for a car payment")).toBe("$1,000.00");
    expect(figure("Loan that payment covers")).toBe("$60,000.00");
  });
});

describe("loan maths", () => {
  it("matches the standard formula and its edges", () => {
    expect(monthlyPayment(10000, 7.5, 36)).toBeCloseTo(311.06, 2);
    expect(monthlyPayment(0, 5, 12)).toBe(0);
    expect(monthlyPayment(100, 5, 0)).toBe(0);
    expect(payOff(0, 10, 10)).toEqual({ months: 0, interest: 0 });
    expect(payOff(1200, 12, 12)).toBeNull();
    expect(monthsToSave(100, 0, 30)).toBe(4);
    expect(formatMonths(1)).toBe("1 month");
    expect(formatMonths(24)).toBe("2 years");
  });
});
