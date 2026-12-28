import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import DividendTrackingPage from "../page";

const mockFetch = jest.fn();
const holding = {
  symbol: "ACME",
  name: "Acme Corp",
  shares: 10,
  dividendPerShare: 4,
  annualDividend: 40,
  yield: 2,
  frequency: "quarterly",
  nextPayDate: "2099-03-15T12:00:00.000Z",
  lastPayDate: null,
};

beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe("Dividend tracker", () => {
  it("lists real holdings with no dead export or calendar", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          holdings: [holding],
          totalAnnualIncome: 40,
          averageYield: 2,
          nextPaymentDate: null,
        },
      }),
    });
    render(<DividendTrackingPage />);
    expect(
      await screen.findByRole("region", { name: "Dividend holdings" }),
    ).toHaveAttribute("tabindex", "0");
    expect(screen.getByText("~$10.00")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /export|calendar/i }),
    ).not.toBeInTheDocument();
  });

  it("announces a failure and retries into the empty state", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: "Dividends are down" }),
    });
    render(<DividendTrackingPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Dividends are down",
    );

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { holdings: [] } }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "No dividend-paying holdings",
      }),
    ).toBeInTheDocument();
  });
});
