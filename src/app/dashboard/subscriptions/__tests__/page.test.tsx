import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: (path: string) => mockPush(path) }),
}));

import SubscriptionsPage from "../page";

const mockFetch = jest.fn();
/** The day `days` from now, sent the way the API sends one: UTC midnight. */
function dayFromNow(days: number): string {
  const now = new Date();
  return new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + days),
  ).toISOString();
}
const row = (over: Record<string, unknown>) => ({
  id: "1",
  name: "Hooli Video",
  merchantName: "Hooli",
  amount: 12,
  frequency: "monthly",
  category: "Entertainment",
  status: "active",
  nextBillingDate: dayFromNow(3),
  annualCost: 144,
  ...over,
});
const serve = (subscriptions: unknown[], ok = true) =>
  mockFetch.mockResolvedValue({ ok, json: async () => ({ subscriptions }) });

beforeEach(() => {
  mockPush.mockClear();
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe("Dashboard subscriptions", () => {
  it("renders rows whose dates are strings, null or unreadable", async () => {
    serve([
      row({}),
      row({ id: "2", name: "Zenith Cloud", amount: 120, frequency: "yearly", category: "Software", nextBillingDate: null }),
      row({ id: "3", name: "Acme News", amount: 3, frequency: "weekly", category: "News", nextBillingDate: "nonsense" }),
      row({ id: "4", name: "Globex Gym", amount: 30, frequency: "quarterly", category: "Fitness", nextBillingDate: "2030-06-15T12:00:00.000Z" }),
      row({ id: "5", name: "Gone TV", status: "cancelled" }),
    ]);
    render(<SubscriptionsPage />);

    expect(await screen.findByText("Next charge in 3 days")).toBeInTheDocument();
    expect(screen.getByText("Next charge Jun 15")).toBeInTheDocument();
    expect(screen.queryByText(/Invalid|NaN/)).not.toBeInTheDocument();
    // 12 + 120/12 + 3*52/12 + 30/3 = 45 a month; the cancelled one is left out.
    expect(screen.getByText("$45.00")).toBeInTheDocument();
    expect(screen.getByText("$540.00")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Cancel Hooli Video" }),
    ).toHaveAttribute("href", "/subscriptions");
    expect(
      screen.queryByRole("link", { name: "Cancel Gone TV" }),
    ).not.toBeInTheDocument();
  });

  it("filters, searches and sorts", async () => {
    serve([
      row({}),
      row({ id: "2", name: "Acme News", amount: 50, category: "Alpha" }),
    ]);
    render(<SubscriptionsPage />);
    await screen.findByText("Hooli Video");
    const names = () =>
      screen
        .getAllByRole("heading", { level: 2 })
        .map((h) => h.textContent)
        .slice(0, 2);

    for (const sort of ["amount", "name", "category"]) {
      fireEvent.change(screen.getByLabelText("Sort by"), {
        target: { value: sort },
      });
      expect(names()).toEqual(["Acme News", "Hooli Video"]);
    }
    fireEvent.click(screen.getByRole("button", { name: "Cancelled" }));
    expect(
      screen.getByText("No subscriptions match your search or filter."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.change(screen.getByLabelText("Search subscriptions"), {
      target: { value: "hooli" },
    });
    expect(
      screen.queryByRole("heading", { name: "Acme News" }),
    ).not.toBeInTheDocument();
  });

  it("sends someone with none to the tracker", async () => {
    serve([]);
    render(<SubscriptionsPage />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Find recurring charges" }),
    );
    expect(mockPush).toHaveBeenCalledWith("/budgeting/subscriptions");
  });

  it("does not show a failed load as no subscriptions", async () => {
    serve([], false);
    render(<SubscriptionsPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load your subscriptions.",
    );
    expect(screen.queryByText("$0.00")).not.toBeInTheDocument();

    serve([row({})]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Hooli Video")).toBeInTheDocument();
  });
});
