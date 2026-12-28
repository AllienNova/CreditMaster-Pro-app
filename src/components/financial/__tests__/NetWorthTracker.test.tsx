import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import NetWorthTracker from "../NetWorthTracker";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" }, loading: false }),
}));

jest.mock("@/components/charts/AreaChart", () => ({
  __esModule: true,
  default: ({ data }: { data: unknown[] }) => (
    <div data-testid="area-chart">{data.length} points</div>
  ),
}));

const ACCOUNTS = [
  {
    id: "a1",
    accountName: "Everyday",
    institutionName: "First Bank",
    accountType: "depository",
    mask: "1111",
    currentBalance: 5000,
  },
  {
    id: "a2",
    accountName: "Card",
    institutionName: "First Bank",
    accountType: "credit",
    mask: "",
    currentBalance: 1200,
  },
];

function answerDashboard(accounts: unknown[], status = 200) {
  server.use(
    rest.get("http://localhost/api/financial/dashboard", (_req, res, ctx) =>
      res(
        ctx.status(status),
        ctx.json({
          data: {
            netWorth: 3800,
            totalAssets: 5000,
            totalLiabilities: 1200,
            accounts,
          },
        }),
      ),
    ),
  );
}

function answerTrend(values: unknown[], status = 200) {
  server.use(
    rest.get("http://localhost/api/financial/aggregated", (_req, res, ctx) =>
      res(
        ctx.status(status),
        ctx.json({ data: { trends: { netWorthTrend: { values } } } }),
      ),
    ),
  );
}

describe("NetWorthTracker", () => {
  it("shows only the linked accounts and their totals", async () => {
    answerDashboard(ACCOUNTS);
    answerTrend([]);
    render(<NetWorthTracker />);

    expect(await screen.findByText("$3,800")).toBeInTheDocument();
    expect(screen.getByText("Everyday")).toBeInTheDocument();
    expect(screen.getByText("Card")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(await screen.findByText(/No history yet/)).toBeInTheDocument();
  });

  it("charts stored snapshots", async () => {
    answerDashboard(ACCOUNTS);
    answerTrend([
      { date: "2026-01-01", value: 3000 },
      { date: "2026-01-02", value: 3100 },
    ]);
    render(<NetWorthTracker />);

    expect(await screen.findByTestId("area-chart")).toHaveTextContent(
      "2 points",
    );
    expect(screen.getByText(/From \$3,000 to \$3,100/)).toBeInTheDocument();
  });

  it("keeps the balances when only the history fails, and can retry it", async () => {
    answerDashboard(ACCOUNTS);
    answerTrend([], 500);
    render(<NetWorthTracker />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/history/);
    expect(await screen.findByText("$3,800")).toBeInTheDocument();

    answerTrend([]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/No history yet/)).toBeInTheDocument();
  });

  it("invites linking when there are no accounts", async () => {
    answerDashboard([]);
    render(<NetWorthTracker />);

    expect(
      await screen.findByRole("link", { name: "Link an account" }),
    ).toHaveAttribute("href", "/financial/accounts");
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    answerDashboard([], 500);
    render(<NetWorthTracker />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    answerDashboard(ACCOUNTS);
    answerTrend([]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("$3,800")).toBeInTheDocument();
  });
});
