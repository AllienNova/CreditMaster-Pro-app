import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import LeaderboardPage from "../page";

const URL = "http://localhost/api/gamification/leaderboard";
const BOARD = {
  type: "weekly_xp",
  periodStart: "2026-06-01T00:00:00Z",
  periodEnd: "2026-06-07T00:00:00Z",
  entries: [{ rank: 1, userId: "u-1", displayName: "Ada", value: 120 }],
  userRank: 4,
  userPercentile: 60,
};

it("shows the rank the route returns and marks the chosen board", async () => {
  server.use(rest.get(URL, (_req, res, ctx) => res(ctx.json(BOARD))));
  render(<LeaderboardPage />);

  expect(await screen.findByText("Ada")).toBeInTheDocument();
  expect(screen.getByText("#4")).toBeInTheDocument();
  expect(screen.getByText("60%")).toBeInTheDocument();

  const streak = screen.getByRole("button", { name: "Longest Streak" });
  await userEvent.click(streak);
  expect(streak).toHaveAttribute("aria-pressed", "true");
});

it("shows a dash, not a zero, when the share below you is unknown", async () => {
  server.use(
    rest.get(URL, (_req, res, ctx) =>
      res(ctx.json({ ...BOARD, userPercentile: undefined })),
    ),
  );
  render(<LeaderboardPage />);
  expect(await screen.findByText("-")).toBeInTheDocument();
});

it("announces a failed load", async () => {
  server.use(rest.get(URL, (_req, res, ctx) => res(ctx.status(500))));
  render(<LeaderboardPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Failed to load leaderboard.",
  );
});
