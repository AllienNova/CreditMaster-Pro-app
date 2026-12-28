import { render, screen } from "@testing-library/react";
import type { StoredReport } from "@/lib/credit-bureau/parse-reports";
import CreditScoreCard from "../CreditScoreCard";

const report = (over: Partial<StoredReport> = {}): StoredReport => ({
  id: "r-1",
  bureau: "transunion",
  reportDate: "2026-12-01",
  score: 720,
  accounts: [],
  inquiries: [],
  publicRecords: [],
  ...over,
});

describe("CreditScoreCard", () => {
  it("shows the bureau, its score and the report date", () => {
    render(<CreditScoreCard report={report()} />);
    expect(screen.getByRole("heading", { name: "TransUnion" })).toBeInTheDocument();
    expect(screen.getByText("720")).toBeInTheDocument();
    expect(screen.getByText("Report dated Dec 1, 2026")).toBeInTheDocument();
  });

  it("never shows a score change, which the report does not carry", () => {
    const { container } = render(<CreditScoreCard report={report()} />);
    expect(container.textContent).not.toMatch(/points|%/);
  });

  it("says so when the report has no score", () => {
    render(<CreditScoreCard report={report({ score: null })} />);
    expect(screen.getByText("This report came without a score.")).toBeInTheDocument();
  });

  it.each([
    [800, "Excellent"],
    [799, "Very good"],
    [739, "Good"],
    [669, "Fair"],
    [579, "Poor"],
  ])("rates %i as %s", (score, label) => {
    render(<CreditScoreCard report={report({ score })} />);
    expect(screen.getByText(`${label}, out of 850`)).toBeInTheDocument();
  });
});
