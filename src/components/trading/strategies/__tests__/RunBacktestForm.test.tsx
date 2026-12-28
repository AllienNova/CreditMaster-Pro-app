import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { RunBacktestForm } from "../RunBacktestForm";

const mockFetch = jest.fn();
const result = {
  symbol: "SPY",
  totalReturnPercent: 4.24,
  maxDrawdownPercent: 2.5,
  winRate: 0.5,
  totalTrades: 4,
};

const answer = (body: unknown, ok = true) =>
  mockFetch.mockResolvedValue({ ok, json: async () => body });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Run test" }));
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
  render(
    <RunBacktestForm
      strategyId="mean-reversion"
      strategyName="Mean Reversion"
      suggestedSymbols={["SPY", "QQQ"]}
    />,
  );
});

it("states the price and that this is for learning before anything runs", () => {
  expect(screen.getByText(/Costs 60 credits/)).toBeInTheDocument();
  expect(screen.getByText(/not\s+advice/)).toBeInTheDocument();
  expect(screen.getByText(/Often used: SPY, QQQ/)).toBeInTheDocument();
});

it("sends the chosen symbols, period and money, and shows what happened", async () => {
  answer({ data: { results: [result, { ...result, symbol: "QQQ", totalTrades: 0 }], saved: true } });
  fill("Stock symbols", "spy, qqq spy");
  fill("Period", "6");
  fill("Starting money ($)", "5000");
  submit();

  expect(await screen.findByText(/\+4\.2% over 4 trades\. 50% made money/)).toBeInTheDocument();
  expect(screen.getByText(/never bought anything/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "See the full result" })).toHaveAttribute(
    "href",
    "/trading/backtest?strategy=Mean%20Reversion",
  );
  const sent = JSON.parse(mockFetch.mock.calls[0][1].body);
  expect(sent).toMatchObject({
    action: "run",
    strategyId: "mean-reversion",
    symbols: ["SPY", "QQQ"],
    initialCapital: 5000,
  });
  const days = (Date.now() - Date.parse(sent.startDate)) / 86_400_000;
  expect(days).toBeGreaterThan(178);
  expect(days).toBeLessThan(187);
});

it("doesn't link to a result that wasn't saved", async () => {
  answer({ data: { results: [{ ...result, totalTrades: 1, totalReturnPercent: -1 }], saved: false } });
  submit();
  expect(await screen.findByText(/-1\.0% over 1 trade\./)).toBeInTheDocument();
  expect(screen.getByText(/couldn't save this result/)).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

it.each([
  ["Stock symbols", " ", /at least one/],
  ["Stock symbols", "A,B,C,D,E,F", /up to 5/],
  ["Starting money ($)", "", /between \$100/],
])("checks %s before sending", async (label, value, words) => {
  fill(label, value);
  submit();
  expect(await screen.findByRole("alert")).toHaveTextContent(words);
  expect(mockFetch).not.toHaveBeenCalled();
});

it("points to credits when there aren't enough", async () => {
  answer({ error: "Insufficient credits", code: "INSUFFICIENT_CREDITS" }, false);
  submit();
  expect(await screen.findByRole("alert")).toHaveTextContent(/costs 60 credits/);
  expect(screen.getByRole("link", { name: "Get more credits" })).toHaveAttribute(
    "href",
    "/settings/credits",
  );
});

it("passes on the server's reason, or a plain one", async () => {
  answer({ error: "We couldn't get past prices for SPY." }, false);
  submit();
  expect(await screen.findByRole("alert")).toHaveTextContent("couldn't get past prices");
  answer({}, false);
  submit();
  expect(await screen.findByText(/didn't run/)).toBeInTheDocument();
});

it("says when the server can't be reached", async () => {
  mockFetch.mockRejectedValue(new Error("offline"));
  submit();
  expect(await screen.findByRole("alert")).toHaveTextContent("couldn't reach the server");
});
