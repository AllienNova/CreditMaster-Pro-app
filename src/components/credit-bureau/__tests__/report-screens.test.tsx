import { fireEvent, render, screen, within } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import type { StoredReport } from "@/lib/credit-bureau/parse-reports";
import CreditReportImport from "../CreditReportImport";
import CreditReportViewer from "../CreditReportViewer";

const REPORT = "http://localhost/api/credit-bureau/report";

const report: StoredReport = {
  id: "r-1",
  bureau: "experian",
  reportDate: "2026-12-01",
  score: null,
  accounts: [
    {
      id: "a-1",
      creditorName: "Harbor Bank",
      accountEnding: "1234",
      balance: 1250.5,
      creditLimit: null,
      paymentStatus: "charged_off",
      openedDate: "2020-03-01",
    },
    {
      id: "a-2",
      creditorName: "Pine Credit Union",
      accountEnding: null,
      balance: 0,
      creditLimit: 500,
      paymentStatus: "current",
      openedDate: null,
    },
  ],
  inquiries: [
    { id: "i-1", creditorName: "Oak Auto", inquiryDate: "2026-11-02", inquiryType: "hard" },
  ],
  publicRecords: [],
};

describe("CreditReportViewer", () => {
  it("shows what the report says and marks what it leaves out", () => {
    render(<CreditReportViewer report={report} />);

    expect(screen.getByText("Harbor Bank, ending 1234")).toBeInTheDocument();
    expect(screen.getByText("$1,250.50")).toBeInTheDocument();
    expect(screen.getByText("$0.00")).toBeInTheDocument();
    expect(screen.getByText("Mar 1, 2020")).toBeInTheDocument();
    expect(screen.getAllByText("Not reported")).toHaveLength(2);
  });

  it("filters by the statuses this report uses", () => {
    render(<CreditReportViewer report={report} />);
    const filter = screen.getByLabelText("Filter by account status");
    expect(within(filter).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "All statuses",
      "Charged off",
      "Current",
    ]);

    fireEvent.change(filter, { target: { value: "charged_off" } });
    expect(screen.getByText(/Harbor Bank/)).toBeInTheDocument();
    expect(screen.queryByText(/Pine Credit Union/)).toBeNull();
  });

  it("searches by name and says when nothing matches", () => {
    render(<CreditReportViewer report={report} />);
    const search = screen.getByLabelText("Search this report");
    fireEvent.change(search, { target: { value: "pine" } });
    expect(screen.queryByText(/Harbor Bank/)).toBeNull();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByRole("status")).toHaveTextContent("Nothing matches your search.");
  });

  it("switches sections and says when one is empty", () => {
    render(<CreditReportViewer report={report} />);
    fireEvent.click(screen.getByRole("button", { name: "Inquiries (1)" }));
    expect(screen.getByRole("button", { name: "Inquiries (1)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Oak Auto")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Public records (0)" }));
    expect(screen.getByRole("status")).toHaveTextContent("This report lists no public records.");
  });
});

describe("CreditReportImport progress", () => {
  const start = () => {
    render(<CreditReportImport />);
    fireEvent.click(screen.getByRole("button", { name: /Experian/ }));
    fireEvent.click(screen.getByRole("button", { name: /API|connect|automatic/i }));
  };

  it("shows a plain waiting message, never an invented percentage", async () => {
    server.use(
      rest.post(REPORT, (_req, res, ctx) => res(ctx.delay("infinite"))),
    );
    start();
    expect(await screen.findByRole("status")).toHaveTextContent(
      /can take a minute/,
    );
    expect(screen.queryByText(/\d+%/)).toBeNull();
  });

  it("announces the number of accounts that arrived", async () => {
    server.use(
      rest.post(REPORT, (_req, res, ctx) =>
        res(
          ctx.json({
            success: true,
            data: { success: true, data: { id: "r-1", accounts: [{}, {}] } },
          }),
        ),
      ),
    );
    start();
    expect(await screen.findByText(/2 accounts/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/2 accounts/);
  });

  it("reports a failed import as an alert", async () => {
    server.use(
      rest.post(REPORT, (_req, res, ctx) =>
        res(ctx.status(503), ctx.json({ error: "Not connected" })),
      ),
    );
    start();
    expect(await screen.findByRole("alert")).toHaveTextContent("Not connected");
  });
});
