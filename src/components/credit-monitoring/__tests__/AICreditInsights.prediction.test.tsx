import { render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import AICreditInsights from "../AICreditInsights";

const mockUser = { id: "1" };
const mockToast = { error: jest.fn(), success: jest.fn() };
jest.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("@/components/ui/Toast", () => ({ useToast: () => mockToast }));

/**
 * The panel used to show the server's "30-day score". No one can say what a
 * score will be, so a prediction in the response must not reach the screen.
 */
describe("AICreditInsights with a server prediction", () => {
  it.each([720, 640])("does not show the predicted score %i", async (score) => {
    const served = jest.fn();
    server.use(
      rest.all("*", (_req, res, ctx) => {
        served();
        return res(
          ctx.json({
            data: {
              predictions: [
                {
                  timeframe: "30_days",
                  predictedScore: score,
                  confidence: 70,
                  factors: [],
                },
              ],
              factorAnalysis: [],
              improvementOpportunities: [],
              alerts: [],
              overallHealthScore: 82,
              recommendedActions: ["Pay before the statement date"],
            },
          }),
        );
      }),
    );

    render(<AICreditInsights />);

    // Proves the response rendered before asserting what is absent from it.
    expect(
      await screen.findByText("Pay before the statement date"),
    ).toBeInTheDocument();
    expect(served).toHaveBeenCalled();
    expect(screen.queryByText(new RegExp(String(score)))).toBeNull();
    expect(screen.queryByText(/prediction|trending/i)).toBeNull();
  });
});
