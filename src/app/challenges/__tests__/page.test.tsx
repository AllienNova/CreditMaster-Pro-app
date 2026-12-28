import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import ChallengesPage from "../page";

const LIST = "http://localhost/api/gamification/challenges";
const JOIN = "http://localhost/api/gamification/challenges/:id/join";
const LEADERS = "http://localhost/api/gamification/leaderboard";
const HOUR = 60 * 60 * 1000;
const inHours = (hours: number) =>
  new Date(Date.now() + hours * HOUR + 60_000).toISOString();

function challenge(over: Record<string, unknown> = {}) {
  return {
    id: "c-1",
    name: "No-spend week",
    description: "Skip extras for a week",
    startDate: inHours(-24),
    endDate: inHours(50),
    goalValue: 7,
    goalUnit: "days",
    participants: 12,
    xpReward: 100,
    userJoined: false,
    ...over,
  };
}

function serve({
  active = [challenge()] as unknown[],
  upcoming = [] as unknown[],
  entries = [] as unknown[],
} = {}) {
  server.use(
    rest.get(LIST, (req, res, ctx) =>
      res(
        ctx.json({
          challenges:
            req.url.searchParams.get("status") === "upcoming"
              ? upcoming
              : active,
        }),
      ),
    ),
    rest.get(LEADERS, (_req, res, ctx) => res(ctx.json({ entries }))),
  );
}

describe("Challenges", () => {
  it("joins a challenge and shows the reader's own progress", async () => {
    serve();
    let joined = "";
    server.use(
      rest.post(JOIN, (req, res, ctx) => {
        joined = String(req.params.id);
        serve({ active: [challenge({ userJoined: true, userProgress: 2 })] });
        return res(ctx.status(201), ctx.json({ participant: {} }));
      }),
    );
    render(<ChallengesPage />);

    await userEvent.click(
      await screen.findByRole("button", { name: "Join No-spend week" }),
    );

    expect(
      await screen.findByText("You have joined: 2 of 7 days"),
    ).toBeInTheDocument();
    expect(joined).toBe("c-1");
    expect(screen.getByRole("status")).toHaveTextContent("You have joined");
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "2");
  });

  it("shows the route's reason when joining is refused", async () => {
    serve();
    server.use(
      rest.post(JOIN, (_req, res, ctx) =>
        res(ctx.status(409), ctx.json({ error: "Challenge is full" })),
      ),
    );
    render(<ChallengesPage />);
    await userEvent.click(await screen.findByRole("button", { name: /^Join/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Challenge is full",
    );
  });

  it("does not claim a join when the network drops", async () => {
    serve();
    server.use(rest.post(JOIN, (_req, res) => res.networkError("offline")));
    render(<ChallengesPage />);
    await userEvent.click(await screen.findByRole("button", { name: /^Join/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not add/);
  });

  it("counts completed challenges on the leaderboard, not a percentage", async () => {
    serve({
      entries: [
        { rank: 1, displayName: "Sam", value: 3 },
        { rank: 2, displayName: "Ari", value: 1, isCurrentUser: true },
      ],
    });
    render(<ChallengesPage />);
    expect(await screen.findByText("3 completed")).toBeInTheDocument();
    expect(screen.getByText("2. Ari (you)")).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View the full leaderboard" }),
    ).toHaveAttribute("href", "/leaderboard");
  });

  it("shows each failed read as a failure, and retries", async () => {
    server.use(
      rest.get(LIST, (_req, res, ctx) => res(ctx.status(500))),
      rest.get(LEADERS, (_req, res) => res.networkError("offline")),
    );
    render(<ChallengesPage />);
    const alerts = await screen.findAllByRole("alert");
    expect(alerts).toHaveLength(2);
    expect(screen.queryByText(/No active challenges/)).not.toBeInTheDocument();

    serve();
    await userEvent.click(
      within(alerts[0]).getByRole("button", { name: "Try again" }),
    );
    expect(await screen.findByText("No-spend week")).toBeInTheDocument();
  });

  it("lists upcoming challenges without a join button", async () => {
    serve({ active: [], upcoming: [challenge({ name: "Next month" })] });
    render(<ChallengesPage />);
    expect(await screen.findByText("No active challenges")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Upcoming" }));
    expect(screen.getByText("Next month")).toBeInTheDocument();
    expect(screen.getByText(/Starts /)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Join/ }),
    ).not.toBeInTheDocument();
  });

  it.each([
    [50, /2 days left/],
    [25, /1 day left/],
    [5, /5 hours left/],
    [0, /Ends within the hour/],
    [-5, /Ended/],
  ])("says how long is left at %s hours", async (hours, text) => {
    serve({ active: [challenge({ endDate: inHours(hours) })] });
    render(<ChallengesPage />);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("copes with a challenge that has no end date", async () => {
    serve({ active: [challenge({ endDate: "soon" })] });
    render(<ChallengesPage />);
    expect(await screen.findByText(/No end date/)).toBeInTheDocument();
  });
});
