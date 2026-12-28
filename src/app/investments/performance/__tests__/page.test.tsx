import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import PerformancePage from "../page";

const noHistory = {
  success: true,
  hasHistory: false,
  data: null,
  periodReturns: [],
};

const history = {
  success: true,
  hasHistory: true,
  data: {
    points: [
      { date: "2026-01-01", value: 1000, dayReturn: 0, cumulativeReturn: 0 },
      { date: "2026-01-02", value: 1100, dayReturn: 10, cumulativeReturn: 10 },
    ],
    totalReturn: 100,
    totalReturnPercent: 10,
    annualizedReturn: 10,
    bestDay: { date: "2026-01-02", return: 10 },
    worstDay: { date: "2026-01-02", return: 10 },
    maxDrawdown: 0,
    maxDrawdownDate: "2026-01-01",
    sharpeRatio: 0,
    volatility: 0,
    winRate: 100,
  },
  periodReturns: [],
};

describe("Portfolio performance page", () => {
  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("shows an honest empty state and lets the reader select a longer period", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => noHistory });
    render(<PerformancePage />);

    expect(
      await screen.findByRole("heading", {
        name: "Not enough performance history",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Portfolio Performance" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Total Return")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^All$/ }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/investments/portfolio/performance?period=ALL",
      ),
    );
    expect(
      await screen.findByRole("heading", {
        name: "Not enough performance history",
      }),
    ).toBeInTheDocument();
  });

  it.each([
    ["HTTP failure", () => Promise.resolve({ ok: false, status: 503 })],
    ["network failure", () => Promise.reject(new Error("Network unavailable"))],
    [
      "unsuccessful response",
      () =>
        Promise.resolve({ ok: true, json: async () => ({ success: false }) }),
    ],
    [
      "missing history",
      () =>
        Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: null }),
        }),
    ],
  ])(
    "shows a retryable error for %s instead of a blank page or fabricated results",
    async (_name, response) => {
      fetchMock
        .mockImplementationOnce(response)
        .mockResolvedValue({ ok: true, json: async () => noHistory });
      render(<PerformancePage />);

      expect(
        await screen.findByRole("heading", {
          name: "Error Loading Performance",
        }),
      ).toBeInTheDocument();
      expect(screen.queryByText("Total Return")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
      expect(
        await screen.findByRole("heading", {
          name: "Not enough performance history",
        }),
      ).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it("renders the persisted performance returned by the API", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => history });
    render(<PerformancePage />);

    expect(await screen.findByText("Total Return")).toBeInTheDocument();
    expect(screen.getByText("$100.00")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Not enough performance history" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Error Loading Performance" }),
    ).not.toBeInTheDocument();
  });

  it("shows alpha only when the server computed one", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => history });
    const { unmount } = render(<PerformancePage />);
    expect(
      await screen.findByText(
        "Needs a benchmark series, which is not tracked yet",
      ),
    ).toBeInTheDocument();
    // The first point has no earlier day, so it is not a daily return.
    expect(screen.getByText("Positive or flat days: 1")).toBeInTheDocument();
    unmount();

    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        ...history,
        data: { ...history.data, alpha: 2 },
      }),
    });
    render(<PerformancePage />);
    expect(
      await screen.findByText("Excess return over benchmark"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Needs a benchmark/)).not.toBeInTheDocument();
  });
});
