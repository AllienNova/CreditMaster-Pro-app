import { fireEvent, render, screen } from "@testing-library/react";
import AISpendingInsights from "../AISpendingInsights";

const mockUser = { id: "user-1" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser }),
}));

const insights = {
  data: {
    anomalyScore: 37,
    anomalies: [
      {
        id: "a1",
        severity: "high",
        description: "Larger than your usual grocery trip",
        amount: 412.5,
        expectedAmount: 120,
        category: "Groceries",
        merchant: "Corner Market",
      },
    ],
    categoryInsights: [
      {
        category: "Dining",
        currentSpending: 600,
        averageSpending: 500,
        percentChange: 20,
      },
      {
        category: "Travel",
        currentSpending: 90,
        averageSpending: 100,
        percentChange: -10,
      },
      {
        category: "Gifts",
        currentSpending: 40,
        averageSpending: 0,
        percentChange: 0,
      },
    ],
  },
};
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const respondWith = (...responses: unknown[]) => {
  const fetchMock = jest.fn();
  responses.forEach((response) => fetchMock.mockResolvedValueOnce(response));
  global.fetch = fetchMock as unknown as typeof fetch;
};

describe("AISpendingInsights", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  it("lists unusual charges against the usual amount", async () => {
    respondWith(ok(insights));
    render(<AISpendingInsights />);
    expect(await screen.findByText("Unusual charges (1)")).toBeInTheDocument();
    expect(
      screen.getByText("$412.50, usually about $120.00, Corner Market, Groceries"),
    ).toBeInTheDocument();
  });

  it("describes each category against the previous period", async () => {
    respondWith(ok(insights));
    render(<AISpendingInsights />);
    expect(
      await screen.findByText("Up 20.0% from $500 in the previous 90 days"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Down 10.0% from $100 in the previous 90 days"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Nothing in the previous 90 days to compare with."),
    ).toBeInTheDocument();
  });

  it("shows no score and no invented savings", async () => {
    respondWith(ok(insights));
    render(<AISpendingInsights />);
    await screen.findByText("Unusual charges (1)");
    expect(screen.queryByText(/37|score/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/potential savings/i)).not.toBeInTheDocument();
  });

  it("says when nothing has been recorded", async () => {
    respondWith(ok({ data: { anomalies: [], categoryInsights: [] } }));
    render(<AISpendingInsights />);
    expect(
      await screen.findByText("No spending recorded in the last 90 days yet."),
    ).toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    respondWith({ ok: false, status: 503, json: async () => ({}) }, ok(insights));
    render(<AISpendingInsights />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Spending insights could not be loaded.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Unusual charges (1)")).toBeInTheDocument();
  });
});
