import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import HoldingsManagement from "../HoldingsManagement";

const mockUser = { id: "u1" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

const holding = {
  id: "h1",
  symbol: "VTI",
  name: "Total Market",
  shares: 4,
  averageCostBasis: 200,
  currentPrice: 200,
  isPricedAtCost: true,
  totalValue: 800,
  totalCost: 800,
  gainLoss: 0,
  gainLossPercent: 0,
  assetType: "etf",
};

beforeEach(() => {
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => ({ success: true, data: [holding] }),
  })) as unknown as typeof fetch;
});

it("says when the price shown is only what was paid", async () => {
  render(<HoldingsManagement />);
  expect(
    await screen.findByText("Your cost, no market price yet"),
  ).toBeInTheDocument();
});

it("edits a holding, and the dialog can be closed", async () => {
  render(<HoldingsManagement />);
  fireEvent.click(await screen.findByRole("button", { name: /edit/i }));
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /edit/i }));
  fireEvent.change(screen.getByLabelText("Shares"), { target: { value: "5" } });
  fireEvent.submit(screen.getByLabelText("Shares").closest("form")!);
  await waitFor(() =>
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/investments/holdings/h1",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ shares: 5, averageCostBasis: 200 }),
      }),
    ),
  );
});
