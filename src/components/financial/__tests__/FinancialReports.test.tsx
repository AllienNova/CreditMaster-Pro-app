import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import FinancialReports from "../FinancialReports";

function answer(
  status: number,
  onQuery?: (query: string) => void,
  disposition?: string,
) {
  server.use(
    rest.get("http://localhost/api/financial/export", (req, res, ctx) => {
      onQuery?.(req.url.searchParams.toString());
      return res(
        ctx.status(status),
        ...(disposition ? [ctx.set("Content-Disposition", disposition)] : []),
        ctx.text("category,amount"),
      );
    }),
  );
}

describe("FinancialReports", () => {
  let downloads: string[];

  beforeEach(() => {
    downloads = [];
    // jsdom implements neither object URLs nor navigation on click.
    URL.createObjectURL = jest.fn(() => "blob:report");
    URL.revokeObjectURL = jest.fn();
    jest
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push(this.download);
      });
  });

  afterEach(() => jest.restoreAllMocks());

  it("lists no saved reports and no format the server cannot make", () => {
    render(<FinancialReports />);

    expect(screen.queryByText(/saved reports/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/pdf|excel/i)).not.toBeInTheDocument();
  });

  it("downloads the spending report for the chosen period", async () => {
    const query = jest.fn();
    answer(200, query, 'attachment; filename="spending-2026.csv"');
    render(<FinancialReports />);

    fireEvent.change(screen.getByLabelText("Period"), {
      target: { value: "365" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    expect(await screen.findByText(/was downloaded/)).toBeInTheDocument();
    expect(query).toHaveBeenCalledWith("type=spending&format=csv&days=365");
    expect(downloads).toEqual(["spending-2026.csv"]);
  });

  it("offers no period for reports the server does not filter by date", async () => {
    const query = jest.fn();
    answer(200, query);
    render(<FinancialReports />);

    fireEvent.change(screen.getByLabelText("Report"), {
      target: { value: "bills" },
    });
    fireEvent.change(screen.getByLabelText("Format"), {
      target: { value: "json" },
    });
    expect(screen.queryByLabelText("Period")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    expect(await screen.findByText(/was downloaded/)).toBeInTheDocument();
    expect(query).toHaveBeenCalledWith("type=bills&format=json");
    expect(downloads).toEqual(["bills.json"]);
  });

  it("reports a failed export and downloads nothing", async () => {
    answer(500);
    render(<FinancialReports />);

    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(downloads).toEqual([]);
  });
});
