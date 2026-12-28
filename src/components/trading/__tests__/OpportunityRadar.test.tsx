import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import { OpportunityRadar } from "../OpportunityRadar";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

const URL = "http://localhost/api/trading/ise";
const serve = (body: object) =>
  server.use(rest.get(URL, (_q, res, ctx) => res(ctx.json(body))));

describe("OpportunityRadar", () => {
  it.each([{ rankings: [] }, {}])(
    "says there are no rankings instead of making some up",
    async (body) => {
      serve(body);
      render(<OpportunityRadar />);
      expect(await screen.findByText("No rankings yet")).toBeInTheDocument();
      expect(screen.queryByText(/AAPL/)).not.toBeInTheDocument();
    },
  );

  it("shows an error with a retry when the request fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    server.use(rest.get(URL, (_q, res, ctx) => res(ctx.status(500))));
    render(<OpportunityRadar />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    serve({ rankings: [] });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No rankings yet")).toBeInTheDocument();
  });

  it("shows a returned ranking and opens its breakdown", async () => {
    serve({
      rankings: [
        {
          id: "r1",
          rank: 1,
          symbol: "XYZ",
          assetClass: "stocks",
          score: 0.71,
          scoreBreakdown: {
            liquidity: 0.9,
            pcttFitness: 0.8,
            opportunity: 0.6,
            realizedEdge: 0.5,
            userFit: 0.4,
          },
        },
      ],
    });
    render(<OpportunityRadar />);
    const row = await screen.findByRole("button", { name: /XYZ/ });
    expect(row).toHaveTextContent("71/100");
    fireEvent.click(row);
    expect(screen.getByText("90/100")).toBeInTheDocument();
    fireEvent.click(row);
    expect(screen.queryByText("90/100")).not.toBeInTheDocument();
  });
});
