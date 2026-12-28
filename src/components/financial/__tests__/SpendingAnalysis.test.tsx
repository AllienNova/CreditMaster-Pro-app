import { fireEvent, render, screen } from "@testing-library/react";
import SpendingAnalysis from "../SpendingAnalysis";

const mockUser = { id: "user-1" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));

jest.mock("@/components/charts", () => ({
  PieChartComponent: () => <div data-testid="pie-chart" />,
  LineChartComponent: () => <div data-testid="line-chart" />,
  BarChartComponent: () => <div data-testid="bar-chart" />,
  AreaChartComponent: () => <div data-testid="area-chart" />,
  ChartContainer: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
jest.mock("../AISpendingInsights", () => ({
  __esModule: true,
  default: () => <div data-testid="ai-spending-insights" />,
}));

/**
 * Mirrors `SpendingAnalysis` in src/lib/financial/financial-service.ts. An
 * earlier mock described a shape the route never produced, so the suite passed
 * while the screen crashed. Keep it aligned with the server.
 */
const spending = {
  data: {
    totalSpending: 4500,
    averageDaily: 150,
    topCategories: [
      {
        category: "Shopping",
        amount: 1200,
        percentage: 26.7,
        transactionCount: 25,
      },
    ],
    topMerchants: [{ merchant: "Amazon", amount: 500, transactionCount: 10 }],
    comparisonToPreviousMonth: 7,
    insights: ["Shopping is your largest category"],
  },
};
const cashFlow = {
  success: true,
  data: {
    monthlyData: [] as Array<Record<string, string | number>>,
    summary: {
      totalIncome: 15000,
      totalExpenses: 12000,
      totalNetFlow: 3000,
      avgMonthlyIncome: 5000,
      avgMonthlyExpenses: 4000,
      avgSavingsRate: 20,
    },
    trends: { income: "stable", expenses: "increasing", netFlow: "stable" },
    health: { status: "excellent", score: 91, factors: ["Praise"] },
    recommendations: ["Your expenses rose over this period."],
  },
};
const interval = { low: 3900, high: 4500, confidence: 83 };
const forecast = {
  forecastId: "f1",
  generatedAt: "2026-12-01T00:00:00.000Z",
  forecastPeriod: { startDate: "2027-01", endDate: "2027-01", months: 1 },
  predictions: [
    {
      month: "2027-01",
      monthLabel: "Jan 2027",
      predictedSpending: 4200,
      predictedIncome: 5000,
      predictedNetFlow: 800,
      confidenceInterval: interval,
      trend: "stable",
      seasonalFactor: 1,
    },
  ],
  categoryForecasts: [
    {
      category: "shopping",
      displayName: "Shopping",
      currentMonthlyAvg: 400,
      predictedMonthlyAvg: 420,
      trend: "increasing",
      percentChange: 5,
      confidenceInterval: interval,
    },
  ],
  accuracy: {
    overallScore: 83,
    mape: 8,
    rmse: 100,
    dataQuality: "good",
    historicalMonths: 6,
  },
  insights: [
    {
      id: "i1",
      type: "warning",
      title: "Spending is rising",
      description: "It rose in each of the last three months",
      impact: "negative",
      confidence: 83,
    },
    {
      id: "i2",
      type: "saving",
      title: "On track to save",
      description: "Invented saving",
      impact: "positive",
      confidence: 83,
      potentialSavings: 640,
    },
  ],
  recommendations: [],
};

let replies: { spending: unknown; cashFlow: unknown; forecast: unknown };

function answer(body: unknown) {
  return body === null
    ? { ok: false, status: 500, json: async () => ({}) }
    : { ok: true, status: 200, json: async () => body };
}

const openTab = async (name: string) =>
  fireEvent.click(await screen.findByRole("button", { name }));

describe("SpendingAnalysis", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    replies = { spending, cashFlow, forecast };
    global.fetch = jest.fn(async (url: string) => {
      if (url.includes("forecast")) return answer(replies.forecast);
      if (/cash-?flow/.test(url)) return answer(replies.cashFlow);
      return answer(replies.spending);
    }) as jest.Mock;
  });

  it("announces loading", () => {
    global.fetch = jest.fn(() => new Promise(() => {})) as jest.Mock;
    render(<SpendingAnalysis />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("shows spending, and says when income is not known", async () => {
    render(<SpendingAnalysis />);
    expect(await screen.findByText("$4,500")).toBeInTheDocument();
    expect(screen.getByText("What stands out")).toBeInTheDocument();
    expect(screen.getAllByText("Not available")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Export to CSV" })).toBeInTheDocument();
  });

  it("says when a period has no spending instead of drawing empty charts", async () => {
    replies.spending = {
      data: {
        ...spending.data,
        totalSpending: 0,
        topCategories: [],
        topMerchants: [],
        insights: [],
      },
    };
    render(<SpendingAnalysis />);
    expect(await screen.findByText("No spending in this period")).toBeInTheDocument();
    expect(screen.queryByTestId("pie-chart")).toBeNull();
    expect(screen.queryByText("Top Merchants")).toBeNull();
  });

  it("reloads for a new period and marks it as chosen", async () => {
    render(<SpendingAnalysis />);
    fireEvent.click(await screen.findByRole("button", { name: "1 Year" }));
    expect(
      await screen.findByRole("button", { name: "1 Year", pressed: true }),
    ).toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    replies.spending = null;
    render(<SpendingAnalysis />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your spending could not be loaded.",
    );
    replies.spending = spending;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("$4,500")).toBeInTheDocument();
  });

  it("shows cash flow without a health score", async () => {
    render(<SpendingAnalysis />);
    await openTab("Cash Flow");
    expect(await screen.findByText("20.0%")).toBeInTheDocument();
    expect(
      screen.getByText("Your expenses rose over this period."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/91|excellent|Praise/)).not.toBeInTheDocument();
  });

  it("does not report a savings rate without income", async () => {
    replies.cashFlow = {
      ...cashFlow,
      data: {
        ...cashFlow.data,
        summary: { ...cashFlow.data.summary, totalIncome: 0 },
      },
    };
    render(<SpendingAnalysis />);
    await openTab("Cash Flow");
    expect(await screen.findByText("Needs income")).toBeInTheDocument();
  });

  it("shows a failed cash flow as an error on its own tab", async () => {
    replies.cashFlow = null;
    render(<SpendingAnalysis />);
    await openTab("Cash Flow");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your cash flow could not be loaded.",
    );
    replies.cashFlow = cashFlow;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("20.0%")).toBeInTheDocument();
  });

  it("labels the forecast as an estimate, with no accuracy or savings claim", async () => {
    render(<SpendingAnalysis />);
    await openTab("Forecast");
    expect(await screen.findByText(/An estimate that extends/)).toHaveTextContent(
      "last 6 months",
    );
    expect(screen.getByText(/It rose in each/)).toBeInTheDocument();
    expect(
      screen.queryByText(/83%|accuracy|Invented saving|640/i),
    ).not.toBeInTheDocument();
  });

  it("withholds a forecast made from under three months", async () => {
    replies.forecast = {
      ...forecast,
      accuracy: { ...forecast.accuracy, historicalMonths: 1 },
    };
    render(<SpendingAnalysis />);
    await openTab("Forecast");
    expect(
      await screen.findByText("Not enough history for a forecast yet"),
    ).toBeInTheDocument();
    expect(screen.queryByText("$4,200")).not.toBeInTheDocument();
  });

  it("does not call a failed forecast a lack of history", async () => {
    replies.forecast = null;
    render(<SpendingAnalysis />);
    await openTab("Forecast");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your forecast could not be loaded.",
    );
    expect(screen.queryByText(/Not enough history/)).not.toBeInTheDocument();
    replies.forecast = forecast;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/An estimate that extends/)).toBeInTheDocument();
  });
});
