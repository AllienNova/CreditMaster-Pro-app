import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import { TradingChartContainer } from "../TradingChartContainer";

jest.mock("../TradingChart", () => ({
  TradingChart: ({ data }: { data: { timestamp: number }[] }) => (
    <div data-testid="chart">{data.map((d) => d.timestamp).join(",")}</div>
  ),
}));

const URL = "http://localhost/api/investments/historical/:symbol";
const bar = (timestamp: string, close: number) => ({
  timestamp,
  open: close,
  high: close,
  low: close,
  close,
  volume: 1000000,
});

let requests: string[];

function serve(bars?: unknown[]) {
  server.use(
    rest.get(URL, (req, res, ctx) => {
      requests.push(`${req.params.symbol}${req.url.search}`);
      return res(ctx.json(bars ? { data: { data: bars } } : {}));
    }),
  );
}

describe("TradingChartContainer", () => {
  beforeEach(() => {
    requests = [];
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  it("draws the returned prices", async () => {
    serve([
      bar("2026-01-01T00:00:00.000Z", 100),
      bar("2026-01-02T00:00:00.000Z", 110),
    ]);
    render(<TradingChartContainer initialSymbol="MSFT" />);
    expect(await screen.findByText("$110.00")).toBeInTheDocument();
    expect(screen.getByText(/10\.00%/)).toBeInTheDocument();
    expect(screen.getByTestId("chart")).toHaveTextContent(
      String(Date.UTC(2026, 0, 1)),
    );
    expect(requests).toEqual(["MSFT?interval=1DAY&limit=300"]);
    expect(screen.queryByText("Quick Trade:")).not.toBeInTheDocument();
  });

  it("says so when there are no prices", async () => {
    serve();
    render(<TradingChartContainer initialSymbol="MSFT" onTradeExecute={jest.fn()} />);
    expect(
      await screen.findByText("No prices found for MSFT."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Quick Trade:")).not.toBeInTheDocument();
  });

  it("shows an error and retries, never sample prices", async () => {
    server.use(rest.get(URL, (_q, res, ctx) => res(ctx.status(502))));
    render(<TradingChartContainer initialSymbol="MSFT" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("MSFT");
    expect(screen.queryByText(/\$\d/)).not.toBeInTheDocument();
    serve([bar("2026-01-01T00:00:00.000Z", 100)]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("$100.00")).toBeInTheDocument();
  });

  it("asks for the chosen timeframe and symbol", async () => {
    serve([]);
    const onSymbolChange = jest.fn();
    render(<TradingChartContainer onSymbolChange={onSymbolChange} />);
    fireEvent.click(screen.getByTitle("1 Hour"));
    await waitFor(() =>
      expect(requests).toContain("AAPL?interval=1HOUR&limit=30"),
    );
    fireEvent.click(screen.getByRole("button", { name: "AAPL" }));
    fireEvent.click(screen.getByRole("button", { name: "NVDA" }));
    await waitFor(() => expect(onSymbolChange).toHaveBeenLastCalledWith("NVDA"));
    expect(screen.queryByTitle("4 Hours")).not.toBeInTheDocument();
    expect(await screen.findByText("No prices found for NVDA.")).toBeInTheDocument();
  });

  it("offers the trade panel only with a handler and a real price", async () => {
    serve([bar("2026-01-01T00:00:00.000Z", 100)]);
    render(<TradingChartContainer onTradeExecute={jest.fn()} />);
    expect(await screen.findByText("Quick Trade:")).toBeInTheDocument();
  });
});
