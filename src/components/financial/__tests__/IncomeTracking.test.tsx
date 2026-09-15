import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import IncomeTracking from "../IncomeTracking";
import { useAuth } from "@/hooks/useAuth";

jest.mock("@/hooks/useAuth", () => ({ useAuth: jest.fn() }));

const originalFetch = global.fetch;
const fetchMock = jest.fn();
const history = (months = 6, name = "Example employer") => ({
  startDate:
    months === 3 ? "2026-06-01" : months === 12 ? "2025-09-01" : "2026-03-01",
  endDateExclusive: "2026-09-01",
  totalCents: 10030,
  averageMonthlyCents: Math.round(10030 / months),
  projectedAnnualCents: Math.round((10030 * 12) / months),
  sources: [
    { name, totalCents: 10030, paymentCount: 2, lastReceived: "2026-08-15" },
  ],
  months: Array.from({ length: months }, (_, index) => ({
    month: new Date(Date.UTC(2026, 8 - months + index, 1))
      .toISOString()
      .slice(0, 7),
    totalCents: index === months - 1 ? 10030 : 0,
  })),
});
const response = (data: unknown, ok = true) =>
  ({
    ok,
    json: async () => JSON.parse(JSON.stringify({ success: ok, data })),
  }) as Response;
const setAuth = (id: string | null, loading = false) => {
  (useAuth as jest.Mock).mockReturnValue({ user: id ? { id } : null, loading });
};

beforeEach(() => {
  jest.clearAllMocks();
  fetchMock.mockReset();
  global.fetch = fetchMock;
  setAuth("owner");
  fetchMock.mockResolvedValue(response(history()));
});
afterAll(() => {
  global.fetch = originalFetch;
});

describe("IncomeTracking", () => {
  it("renders actual JSON date strings and exact cents, including empty months", async () => {
    render(<IncomeTracking />);
    expect(await screen.findByText("Example employer")).toBeInTheDocument();
    const sources = screen.getByRole("region", { name: "Income sources" });
    expect(within(sources).getByText("$100.30")).toBeInTheDocument();
    expect(sources).toHaveTextContent("Aug 15, 2026");
    const monthly = screen.getByRole("region", { name: "Monthly income" });
    expect(within(monthly).getByText("Mar 2026")).toBeInTheDocument();
    expect(within(monthly).getAllByText("$0.00")).toHaveLength(5);
    expect(screen.getByText("$16.72")).toBeInTheDocument();
    expect(screen.getByText("$200.60")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/financial/income/history?months=6",
      expect.objectContaining({
        signal: expect.any(AbortSignal),
        cache: "no-store",
      }),
    );
  });

  it.each([
    ["3 months", 3],
    ["1 year", 12],
  ] as const)("loads the selected %s period", async (label, months) => {
    render(<IncomeTracking />);
    await screen.findByText("Example employer");
    fetchMock.mockResolvedValueOnce(
      response(history(months, "Selected period employer")),
    );
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(screen.queryByText("Example employer")).not.toBeInTheDocument();
    expect(
      await screen.findByText("Selected period employer"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: label }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(fetchMock).toHaveBeenLastCalledWith(
      `/api/financial/income/history?months=${months}`,
      expect.any(Object),
    );
  });

  it("explains an empty categorized income history", async () => {
    const empty = history();
    fetchMock.mockResolvedValueOnce(
      response({
        ...empty,
        totalCents: 0,
        averageMonthlyCents: 0,
        projectedAnnualCents: 0,
        sources: [],
        months: empty.months.map((month) => ({ ...month, totalCents: 0 })),
      }),
    );
    render(<IncomeTracking />);
    expect(
      await screen.findByText(/No categorized income was found/),
    ).toBeInTheDocument();
    expect(screen.getByText(/excludes pending payments/)).toBeInTheDocument();
  });

  it("shows a recoverable error instead of fabricated zero income", async () => {
    fetchMock.mockResolvedValueOnce(response(null, false));
    render(<IncomeTracking />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to load income history",
    );
    expect(screen.queryByText("$0.00")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Example employer")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([{ transactions: [] }, { ...history(), totalCents: -1 }, history(3)])(
    "rejects malformed or wrong-period responses",
    async (data) => {
      fetchMock.mockResolvedValueOnce(response(data));
      render(<IncomeTracking />);
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Unable to load income history",
      );
      expect(screen.queryByText("Example employer")).not.toBeInTheDocument();
    },
  );

  it("waits for authentication and avoids requests when signed out", async () => {
    setAuth(null, true);
    const { rerender } = render(<IncomeTracking />);
    expect(
      screen.getByRole("status", { name: "Loading income history" }),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    setAuth(null);
    rerender(<IncomeTracking />);
    expect(screen.getByRole("status")).toHaveTextContent("Sign in");
    expect(fetchMock).not.toHaveBeenCalled();
    setAuth("owner");
    rerender(<IncomeTracking />);
    expect(await screen.findByText("Example employer")).toBeInTheDocument();
  });

  it("hides the previous account's data immediately when accounts change", async () => {
    const { rerender } = render(<IncomeTracking />);
    await screen.findByText("Example employer");
    let resolve: (value: Response) => void = () => {
      throw new Error("Missing pending request");
    };
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((done) => {
          resolve = done;
        }),
    );
    setAuth("other");
    rerender(<IncomeTracking />);
    expect(screen.queryByText("Example employer")).not.toBeInTheDocument();
    await act(async () => {
      resolve(response(history(6, "Other account employer")));
    });
    expect(
      await screen.findByText("Other account employer"),
    ).toBeInTheDocument();
  });

  it("ignores an old response after the selected period changes", async () => {
    let resolveOld: (value: Response) => void = () => {
      throw new Error("Missing pending request");
    };
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((done) => {
          resolveOld = done;
        }),
    );
    render(<IncomeTracking />);
    const oldSignal = fetchMock.mock.calls[0][1].signal as AbortSignal;
    fetchMock.mockResolvedValueOnce(
      response(history(3, "Current period employer")),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "3 months" }),
    );
    expect(
      await screen.findByText("Current period employer"),
    ).toBeInTheDocument();
    expect(oldSignal.aborted).toBe(true);
    await act(async () => {
      resolveOld(response(history(6, "Stale employer")));
    });
    expect(screen.queryByText("Stale employer")).not.toBeInTheDocument();
    expect(screen.getByText("Current period employer")).toBeInTheDocument();
  });

  it("aborts its request on unmount", async () => {
    fetchMock.mockImplementationOnce(() => new Promise(() => {}));
    const { unmount } = render(<IncomeTracking />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;
    unmount();
    expect(signal.aborted).toBe(true);
  });
});
