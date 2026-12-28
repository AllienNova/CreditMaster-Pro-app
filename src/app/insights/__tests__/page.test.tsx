import { fireEvent, render, screen } from "@testing-library/react";
import { useAIInsights } from "@/hooks/useAIInsights";
import InsightsPage from "../page";

jest.mock("@/hooks/useAIInsights", () => ({ useAIInsights: jest.fn() }));
jest.mock("@/components/ai", () => ({
  InsightCard: ({ insight, onDismiss }: { insight: { title: string }; onDismiss: () => void }) => (
    <button type="button" onClick={onDismiss}>{insight.title}</button>
  ),
  NudgeToast: (p: { onAccept: () => void; onDismiss: () => void; onSnooze: () => void }) => (
    <>
      <button type="button" onClick={p.onAccept}>accept</button>
      <button type="button" onClick={p.onDismiss}>dismiss</button>
      <button type="button" onClick={p.onSnooze}>snooze</button>
    </>
  ),
}));

const refreshInsights = jest.fn();
const respondToNudge = jest.fn();

const give = (over: Record<string, unknown> = {}) =>
  jest.mocked(useAIInsights).mockReturnValue({
    insights: null,
    nudges: [],
    spendingAnalysis: null,
    loading: false,
    error: null,
    refreshInsights,
    respondToNudge,
    analyzeTransaction: jest.fn(),
    ...over,
  } as unknown as ReturnType<typeof useAIInsights>);

describe("Insights page", () => {
  it("announces loading", () => {
    give({ loading: true });
    render(<InsightsPage />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("offers a retry on error and shows nothing else", () => {
    give({ error: "boom" });
    render(<InsightsPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We could not load your insights.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refreshInsights).toHaveBeenCalled();
  });

  it("points to real data when there is nothing to show", () => {
    give({ spendingAnalysis: { transactionCount: 0 } });
    const { container } = render(<InsightsPage />);
    expect(screen.getByText("Nothing to show right now")).toBeInTheDocument();
    expect(container).not.toHaveTextContent(/\d/);
  });

  it("shows what the service returned", () => {
    give({
      insights: {
        personality: { type: "careful_saver", riskScore: 4 },
        insights: [{ title: "Groceries went up" }],
        coaching: {
          suggestedActions: [{ title: "Review bills", description: "Two are new." }],
        },
      },
      nudges: [{ id: "n1" }],
      spendingAnalysis: {
        totalSpending: 1200,
        transactionCount: 30,
        averageTransaction: 40,
        recommendations: ["Set a grocery budget"],
      },
    });
    render(<InsightsPage />);

    expect(screen.getByText("careful saver")).toBeInTheDocument();
    expect(screen.getByText("Comfort with risk: 4 out of 10")).toBeInTheDocument();
    expect(screen.getByText("$1,200")).toBeInTheDocument();
    expect(screen.getByText("Set a grocery budget")).toBeInTheDocument();
    expect(screen.getByText("Review bills")).toBeInTheDocument();

    fireEvent.click(screen.getByText("accept"));
    fireEvent.click(screen.getByText("dismiss"));
    fireEvent.click(screen.getByText("snooze"));
    expect(respondToNudge.mock.calls).toEqual([
      ["n1", "accepted"],
      ["n1", "dismissed"],
      ["n1", "snoozed"],
    ]);

    fireEvent.click(screen.getByText("Groceries went up"));
    expect(screen.queryByText("Groceries went up")).toBeNull();
  });
});
