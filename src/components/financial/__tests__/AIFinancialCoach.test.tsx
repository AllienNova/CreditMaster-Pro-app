import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AIFinancialCoach from "../AIFinancialCoach";

const mockUser = { id: "user-1" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser }),
}));

/** Mirrors `coachDashboardResponseSchema` in src/lib/financial/coach-dashboard-view.ts. */
const dashboard = {
  userId: "user-1",
  generatedAt: "2026-12-01T00:00:00.000Z",
  topRecommendations: [
    {
      id: "rec-1",
      type: "emergency_fund",
      priority: "critical",
      title: "Build a cash cushion",
      description: "Your savings cover less than one month of expenses.",
      rationale: "A cushion keeps a surprise bill off a card.",
      potentialSavings: 1200,
      actionSteps: [
        { id: "s1", order: 1, title: "Open a savings account", description: "" },
      ],
    },
  ],
  snapshot: {
    healthScore: 72,
    healthGrade: "C",
    netWorth: 25000,
    totalDebt: 8000,
    monthlyIncome: 5000,
    monthlyExpenses: 3000,
    savingsRate: 20,
    emergencyFundMonths: 2,
  },
};

const ok = (body: unknown) => ({
  ok: true,
  status: 200,
  json: async () => body,
});
const failure = (status: number) => ({
  ok: false,
  status,
  json: async () => ({ error: "x" }),
});
const useResponses = (...responses: unknown[]) => {
  const fetchMock = jest.fn();
  responses.forEach((response) => fetchMock.mockResolvedValueOnce(response));
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
};

async function askQuestion(text: string) {
  fireEvent.click(await screen.findByRole("button", { name: "Ask your coach" }));
  fireEvent.change(screen.getByLabelText("What would you like to know?"), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
}

describe("AIFinancialCoach", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  it("announces loading", () => {
    global.fetch = jest.fn(() => new Promise(() => {})) as jest.Mock;
    render(<AIFinancialCoach />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("shows the account's own figures and the first step", async () => {
    useResponses(ok(dashboard));
    render(<AIFinancialCoach />);
    expect(await screen.findByText("$25,000")).toBeInTheDocument();
    expect(screen.getByText("$8,000")).toBeInTheDocument();
    expect(screen.getByText("2.0 months of expenses")).toBeInTheDocument();
    expect(screen.getByText("Build a cash cushion")).toBeInTheDocument();
    expect(screen.getByText("Look at this first")).toBeInTheDocument();
    expect(screen.getByText("Open a savings account")).toBeInTheDocument();
  });

  it("leaves out the health score and the assumed savings", async () => {
    useResponses(ok(dashboard));
    render(<AIFinancialCoach />);
    await screen.findByText("$25,000");
    expect(screen.queryByText(/health score/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/72/)).not.toBeInTheDocument();
    expect(screen.queryByText(/1,200/)).not.toBeInTheDocument();
    expect(screen.queryByText(/baby steps/i)).not.toBeInTheDocument();
  });

  it("offers to link an account when there are no figures", async () => {
    useResponses(
      ok({
        ...dashboard,
        topRecommendations: [],
        snapshot: {
          ...dashboard.snapshot,
          netWorth: 0,
          totalDebt: 0,
          monthlyIncome: 0,
          monthlyExpenses: 0,
        },
      }),
    );
    render(<AIFinancialCoach />);
    expect(await screen.findByText("No account figures yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Link an account" })).toHaveAttribute(
      "href",
      "/financial/accounts",
    );
    expect(screen.getByText(/No recommendations yet/)).toBeInTheDocument();
  });

  it("says so when loading fails, and retries", async () => {
    useResponses(failure(500), ok(dashboard));
    render(<AIFinancialCoach />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your coach overview could not be loaded.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("$25,000")).toBeInTheDocument();
  });

  it("sends the question and shows the answer", async () => {
    const fetchMock = useResponses(
      ok(dashboard),
      ok({
        data: {
          advice: {
            answer: "Start with the highest rate.",
            actionSteps: ["List each debt"],
          },
        },
      }),
    );
    render(<AIFinancialCoach />);
    await askQuestion("Which debt should I pay first?");
    expect(
      await screen.findByText("Start with the highest rate."),
    ).toBeInTheDocument();
    expect(screen.getByText("List each debt")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/ai/financial-coach/advice",
      expect.objectContaining({
        body: JSON.stringify({ question: "Which debt should I pay first?" }),
      }),
    );
  });

  it.each([
    [429, /Too many questions/],
    [500, /could not answer/],
  ])("shows an error, not an answer, on a %i", async (status, message) => {
    useResponses(ok(dashboard), failure(status));
    render(<AIFinancialCoach />);
    await askQuestion("Which debt should I pay first?");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("does not send a question that is too short", async () => {
    const fetchMock = useResponses(ok(dashboard));
    render(<AIFinancialCoach />);
    await askQuestion("Hi");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
  });
});
