import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { Holding } from "@/lib/investments/types/portfolio.types";
import HoldingsManagement from "../HoldingsManagement";
import { holdingsToCsv } from "../holdingsCsv";

const mockUser = { id: "user-1" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));

const holding: Holding = {
  id: "h1",
  userId: "user-1",
  symbol: "AAA",
  name: "Alpha",
  shares: 10,
  averageCostBasis: 100,
  currentPrice: 90,
  totalValue: 900,
  totalCost: 1000,
  gainLoss: -100,
  gainLossPercent: -10,
  isPricedAtCost: false,
  assetType: "stock",
  lastUpdated: new Date("2026-12-01"),
  createdAt: new Date("2026-12-01"),
};
const fund: Holding = {
  ...holding,
  id: "h2",
  symbol: "BBB",
  name: "Beta",
  shares: 5,
  averageCostBasis: 50,
  currentPrice: 50,
  totalValue: 250,
  totalCost: 250,
  gainLoss: 0,
  gainLossPercent: 0,
  isPricedAtCost: true,
  assetType: "etf",
};

const originalFetch = global.fetch;
const mockFetch = jest.fn();
let holdings: Holding[];
let writeAnswer: () => Promise<{ ok: boolean }>;

beforeEach(() => {
  holdings = [holding, fund];
  writeAnswer = async () => ({ ok: true });
  mockFetch.mockImplementation(async (_url: string, init?: RequestInit) =>
    init
      ? writeAnswer()
      : { ok: true, json: async () => ({ success: true, data: holdings }) },
  );
  global.fetch = mockFetch as unknown as typeof fetch;
});
afterEach(() => {
  global.fetch = originalFetch;
});

const symbols = () =>
  screen.getAllByRole("rowheader").map((cell) => cell.textContent);
const writes = () => mockFetch.mock.calls.filter(([, init]) => init);

it("shows totals and withholds a gain that has no price behind it", async () => {
  render(<HoldingsManagement />);
  expect(await screen.findByText("$1,150.00")).toBeInTheDocument();
  expect(
    screen.getByText("-10.00% on holdings with a saved price"),
  ).toBeInTheDocument();
  expect(
    within(screen.getByRole("row", { name: /BBB/ })).getAllByText(
      "Not available",
    ),
  ).toHaveLength(2);
});

it("sorts by the chosen column and keeps rows without a figure last", async () => {
  render(<HoldingsManagement />);
  await screen.findByTestId("holdings-list");
  expect(symbols()).toEqual(["AAA", "BBB"]);

  const shares = screen.getByRole("button", { name: "Shares" });
  fireEvent.click(shares);
  fireEvent.click(shares);
  expect(symbols()).toEqual(["BBB", "AAA"]);
  expect(shares.closest("th")).toHaveAttribute("aria-sort", "ascending");

  fireEvent.click(screen.getByRole("button", { name: "Symbol" }));
  expect(symbols()).toEqual(["AAA", "BBB"]);

  fireEvent.click(screen.getByRole("button", { name: "Gain/Loss" }));
  expect(symbols()).toEqual(["AAA", "BBB"]);
});

it("filters by asset type and says when none match", async () => {
  render(<HoldingsManagement />);
  const filter = await screen.findByLabelText("Asset type");
  fireEvent.change(filter, { target: { value: "etf" } });
  expect(symbols()).toEqual(["BBB"]);
  expect(screen.getByText("Needs a saved price")).toBeInTheDocument();
  fireEvent.change(filter, { target: { value: "bond" } });
  expect(screen.getByText("No holdings of this type.")).toBeInTheDocument();
});

it("shows an empty state without totals", async () => {
  holdings = [];
  render(<HoldingsManagement />);
  expect(await screen.findByText(/No holdings yet/)).toBeInTheDocument();
  expect(screen.queryByTestId("summary-card")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
});

it.each([
  ["a refused request", { ok: false, status: 500 }],
  [
    "an answer without data",
    { ok: true, json: async () => ({ success: false }) },
  ],
])("offers a retry after %s", async (_name, answer) => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  mockFetch.mockResolvedValueOnce(answer);
  render(<HoldingsManagement />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "We could not load your holdings.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByTestId("holdings-list")).toBeInTheDocument();
});

describe("adding", () => {
  const open = async () => {
    render(<HoldingsManagement />);
    fireEvent.click(await screen.findByTestId("add-holding-button"));
  };
  const save = () =>
    fireEvent.click(screen.getByRole("button", { name: "Save holding" }));
  const fill = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("checks the entries, then sends them and reloads", async () => {
    await open();
    save();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a symbol.");
    fill("Symbol", " ccc ");
    save();
    expect(screen.getByRole("alert")).toHaveTextContent("greater than 0");
    expect(writes()).toHaveLength(0);

    fill("Name (optional)", "Gamma");
    fill("Shares", "2.5");
    fill("Avg cost (USD)", "40");
    fireEvent.change(screen.getByTestId("holding-asset-type-select"), {
      target: { value: "crypto" },
    });
    save();
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    const [url, init] = writes()[0];
    expect(url).toBe("/api/investments/holdings");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      symbol: "CCC",
      name: "Gamma",
      shares: 2.5,
      averageCostBasis: 40,
      assetType: "crypto",
    });
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["refuses", async () => ({ ok: false }), /was not added. Please try again/],
    [
      "cannot be reached",
      async () => {
        throw new TypeError("offline");
      },
      /was not added. Check your connection/,
    ],
  ])("keeps the entries when the server %s", async (_n, answer, message) => {
    writeAnswer = answer;
    await open();
    fill("Symbol", "CCC");
    fill("Shares", "1");
    fill("Avg cost (USD)", "2");
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByLabelText("Symbol")).toHaveValue("CCC");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

it("saves edited shares and cost", async () => {
  render(<HoldingsManagement />);
  fireEvent.click(await screen.findByRole("button", { name: "Edit AAA" }));
  const shares = screen.getByLabelText("Shares");
  expect(shares).toHaveValue(10);
  fireEvent.change(shares, { target: { value: "0" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(screen.getByRole("alert")).toHaveTextContent("greater than 0");

  fireEvent.change(shares, { target: { value: "12" } });
  fireEvent.change(screen.getByLabelText("Avg cost (USD)"), {
    target: { value: "95" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  const [url, init] = writes()[0];
  expect(url).toBe("/api/investments/holdings/h1");
  expect(init.method).toBe("PATCH");
  expect(JSON.parse(init.body)).toEqual({ shares: 12, averageCostBasis: 95 });
});

it("deletes only after the person confirms", async () => {
  render(<HoldingsManagement />);
  fireEvent.click(await screen.findByRole("button", { name: "Delete AAA" }));
  expect(writes()).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Delete holding" }));
  await waitFor(() => expect(writes()).toHaveLength(1));
  expect(writes()[0][1].method).toBe("DELETE");
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
});

describe("CSV export", () => {
  it("leaves missing figures empty and quotes text", () => {
    const csv = holdingsToCsv([
      { ...holding, name: '=SUM(A1), "Alpha"' },
      { ...fund, shares: Number.NaN },
    ]);
    expect(csv.split("\n").slice(1)).toEqual([
      `"AAA","'=SUM(A1), ""Alpha""",10,100.00,90.00,900.00,-100.00,-10.00`,
      `"BBB","Beta",,50.00,,250.00,,`,
    ]);
  });

  it("downloads the holdings shown", async () => {
    const createObjectURL = jest.fn(() => "blob:csv");
    const revokeObjectURL = jest.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = jest
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    render(<HoldingsManagement />);
    fireEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:csv");
    click.mockRestore();
  });
});
