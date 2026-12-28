import { render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import VitalityScorePage from "../page";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" }, loading: false }),
}));

describe("VitalityScorePage", () => {
  it("shows the server's score and no ranking or promised points", async () => {
    server.use(
      rest.get("http://localhost/api/financial/ai-insights", (_req, res, ctx) =>
        res(
          ctx.json({
            data: {
              insights: [],
              predictions: [],
              healthScore: 51,
              healthTrend: "stable",
            },
          }),
        ),
      ),
    );

    render(<VitalityScorePage />);

    expect(await screen.findByText("51/100")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.queryByText(/of users/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\+\d+ (pts|points)/)).not.toBeInTheDocument();
  });
});
