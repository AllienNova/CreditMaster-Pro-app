import {
  render,
  screen,
  waitFor,
  fireEvent,
  within,
} from "@testing-library/react";
import AIBillsOptimizer, { ordinal } from "../AIBillsOptimizer";

// Mock useAuth - arrow function wrapper survives resetMocks
const mockUser = { id: "user-1", email: "test@test.com" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser }),
}));

// Mock useToast
const mockError = jest.fn();
const mockSuccess = jest.fn();
const mockToast = { error: mockError, success: mockSuccess };
jest.mock("@/components/ui/Toast", () => ({
  useToast: () => mockToast,
}));

// Mock next/link
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode;
    href: string;
  }) => <a href={href}>{children}</a>,
}));

/**
 * Mirrors the server's contract. `estimatedSavings`, `successProbability`,
 * `bestTimeToCall`, `tips`, `usageScore`, `lastUsed` and the
 * keep/downgrade/cancel `recommendation` are gone: the route returned all of
 * them from a hardcoded object, to every user, and this fixture used to
 * assert each one.
 */
const mockData = {
  success: true,
  data: {
    bills: [
      {
        id: "bill-1",
        name: "Internet Service",
        category: "utilities",
        provider: "Example ISP",
        amount: 89.99,
        frequency: "monthly",
        monthlyAmount: 89.99,
        dueDay: 5,
        isVariable: false,
      },
    ],
    monthlyTotal: 89.99,
    byCategory: [
      { category: "utilities", monthlyAmount: 89.99, billCount: 1 },
    ],
    dueDateClusters: [],
    amountIncreases: [
      {
        id: "bill-1",
        name: "Internet Service",
        averageAmount: 80,
        lastPaidAmount: 89.99,
        increase: 9.99,
        increasePercent: 12.5,
      },
    ],
    variableBills: [],
    negotiation: {
      attempts: 2,
      successes: 1,
      successRate: 50,
      totalMonthlySaved: 12,
    },
  },
};

const ok = (body: unknown) =>
  jest.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve(body) }),
  ) as jest.Mock;

describe("ordinal", () => {
  it.each([
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [4, "4th"],
    [21, "21st"],
    [22, "22nd"],
    [23, "23rd"],
    [31, "31st"],
  ])("writes %i as %s", (day, expected) => {
    expect(ordinal(day)).toBe(expected);
  });

  it.each([11, 12, 13])("writes the teens as %ith, not %ist/nd/rd", (day) => {
    expect(ordinal(day)).toBe(`${day}th`);
  });
});

describe("AIBillsOptimizer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("writes one bill and one attempt in the singular", async () => {
    global.fetch = ok({
      success: true,
      data: {
        ...mockData.data,
        negotiation: {
          attempts: 1,
          successes: 1,
          successRate: 100,
          totalMonthlySaved: 12,
        },
      },
    });

    render(<AIBillsOptimizer />);

    await waitFor(() => {
      expect(
        screen.getByText(/Across 1 active bill, each normalised to a month\./i),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Saved per month across 1 successful attempt of 1\./i),
    ).toBeInTheDocument();
  });

  it("renders loading skeleton initially", () => {
    global.fetch = jest.fn(
      () => new Promise(() => {}), // never resolves
    ) as jest.Mock;

    render(<AIBillsOptimizer />);
    expect(document.querySelector(".animate-pulse")).toBeInTheDocument();
  });

  it("shows an error, not a blank space, when the read fails", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 500 }),
    ) as jest.Mock;

    render(<AIBillsOptimizer />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your bill analysis could not be loaded.",
    );
  });

  it("shows the monthly total, not an invented score", async () => {
    global.fetch = ok(mockData);

    render(<AIBillsOptimizer />);

    await waitFor(() => {
      expect(screen.getByText("Bill Analysis")).toBeInTheDocument();
    });

    expect(screen.getByText("$89.99")).toBeInTheDocument();
    // The card used to headline "72/100" and "$32" — both hardcoded.
    expect(screen.queryByText(/\/100/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Optimization Score/i)).not.toBeInTheDocument();
  });

  it("compares a bill against its own average, not a competitor's price", async () => {
    global.fetch = ok(mockData);

    render(<AIBillsOptimizer />);

    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: "Charged more than usual" }),
      ).toBeInTheDocument();
    });

    const increases = within(
      screen.getByRole("region", { name: "Charged more than usual" }),
    );
    expect(increases.getByText("Internet Service")).toBeInTheDocument();
    expect(
      increases.getByText(
        /Last charged \$89\.99, against an average of \$80\. Up \$9\.99 \(12\.5%\)\./,
      ),
    ).toBeInTheDocument();

    // None of the negotiation fabrications may appear.
    expect(screen.queryByText("easy")).not.toBeInTheDocument();
    expect(screen.queryByText("80%")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Mention competitor pricing/i),
    ).not.toBeInTheDocument();
  });

  it("reports the caller's real negotiation record", async () => {
    global.fetch = ok(mockData);

    render(<AIBillsOptimizer />);

    await waitFor(() => {
      expect(screen.getByText("$12")).toBeInTheDocument();
    });

    expect(
      screen.getByText(/Saved per month across 1 successful attempt of 2\./i),
    ).toBeInTheDocument();
  });

  it("refuses to render a degraded read as a user with no bills", async () => {
    global.fetch = ok({
      degraded: true,
      success: true,
      data: {
        bills: [],
        monthlyTotal: 0,
        byCategory: [],
        dueDateClusters: [],
        amountIncreases: [],
        variableBills: [],
        negotiation: null,
      },
      _meta: { fallback: true },
    });

    render(<AIBillsOptimizer />);

    await waitFor(() => {
      expect(screen.getByText(/could not be loaded/i)).toBeInTheDocument();
    });

    expect(screen.queryByText("$0")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /try again/i }),
    ).toBeInTheDocument();
  });

  it("toggles collapse/expand", async () => {
    global.fetch = ok(mockData);

    render(<AIBillsOptimizer />);

    await waitFor(() => {
      expect(screen.getByText("Bill Analysis")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Collapse"));
    expect(screen.queryByText("Internet Service")).not.toBeInTheDocument();
    expect(screen.getByText("Expand")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Expand"));
    expect(screen.getByText("Internet Service")).toBeInTheDocument();
  });

  it("calls toast.error when fetch fails", async () => {
    global.fetch = jest.fn(() =>
      Promise.reject(new Error("Network error")),
    ) as jest.Mock;

    render(<AIBillsOptimizer />);

    await waitFor(() => {
      expect(mockError).toHaveBeenCalledWith(
        "Failed to load bill analysis",
        "Please try again later",
      );
    });
  });

  it("leaves out a monthly figure it cannot work out, and says when empty", async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        ...mockData,
        data: {
          ...mockData.data,
          bills: [],
          byCategory: [],
          variableBills: [
            { ...mockData.data.bills[0], id: "v1", name: "Water", monthlyAmount: null },
          ],
        },
      }),
    })) as unknown as typeof fetch;
    render(<AIBillsOptimizer />);
    expect(await screen.findByText("Water")).toBeInTheDocument();
    expect(
      screen.getByText(/No recurring bills are recorded yet/),
    ).toBeInTheDocument();
  });
});
