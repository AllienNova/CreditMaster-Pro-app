import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import ProgressPage from "../page";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" }, loading: false }),
}));

const PROGRESS = {
  xp: { current: 40, toNextLevel: 60, totalEarned: 1240 },
  level: { current: 2, title: "Budget Beginner", progress: 40 },
  streak: { days: 1, multiplier: 1, longestStreak: 3 },
};

function answer(achievements: unknown[], progressStatus = 200) {
  server.use(
    rest.get("http://localhost/api/gamification/progress", (_req, res, ctx) =>
      res(ctx.status(progressStatus), ctx.json(PROGRESS)),
    ),
    rest.get(
      "http://localhost/api/gamification/achievements",
      (_req, res, ctx) => res(ctx.json({ data: { achievements } })),
    ),
  );
}

describe("ProgressPage", () => {
  it("shows the stored level, points, streak and achievements", async () => {
    answer([
      {
        id: "a",
        completedAt: "2026-02-03T12:00:00Z",
        progressPercent: 100,
        achievement: { name: "First budget", description: "Made a budget" },
      },
      {
        id: "b",
        completedAt: null,
        progressPercent: 33.4,
        achievement: { name: "Saver", description: "Save for 3 months" },
      },
    ]);
    render(<ProgressPage />);

    expect(await screen.findByText("Budget Beginner")).toBeInTheDocument();
    expect(screen.getByText("1,240")).toBeInTheDocument();
    expect(screen.getByText("1 day")).toBeInTheDocument();
    expect(screen.getByText(/^Earned /)).toBeInTheDocument();
    expect(screen.getByText("33% complete")).toBeInTheDocument();
  });

  it("shows an empty state, not sample milestones", async () => {
    answer([]);
    render(<ProgressPage />);

    expect(await screen.findByText("No achievements yet")).toBeInTheDocument();
    expect(
      screen.queryByText("First Successful Dispute"),
    ).not.toBeInTheDocument();
  });

  it("offers a retry after a failure", async () => {
    answer([], 500);
    render(<ProgressPage />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    answer([]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Budget Beginner")).toBeInTheDocument();
  });
});
