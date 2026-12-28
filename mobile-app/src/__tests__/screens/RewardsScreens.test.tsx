/** Rewards screens: figures from /gamification/* only, honest states. */
import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { Alert } from "react-native";

type Reply = { success: boolean; data?: unknown; error?: { message: string; code: string } };

/** What the API answers, by path without its query string. */
let mockReplies: Record<string, Reply | Promise<Reply>> = {};
const mockCalls: { method: string; path: string; body?: unknown }[] = [];
let mockParams: Record<string, string> = {};
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };

jest.mock("expo-router", () => ({
  get router() {
    return mockRouter;
  },
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  Redirect: "Redirect",
}));
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../../services/api/client", () => {
  const call = (method: string) => async (path: string, body?: unknown) => {
    mockCalls.push({ method, path, body });
    const reply = mockReplies[`${method} ${path.split("?")[0]}`];
    if (!reply) throw new Error(`Unexpected request: ${method} ${path}`);
    return reply;
  };
  const api = {
    get: call("GET"),
    post: call("POST"),
    patch: call("PATCH"),
    delete: call("DELETE"),
  };
  return { __esModule: true, api, default: api, API_BASE_URL: "https://test/api" };
});

const ok = (data: unknown): Reply => ({ success: true, data });
const failed: Reply = {
  success: false,
  error: { message: "Server error", code: "HTTP_500" },
};
const pending = () => new Promise<Reply>(() => undefined);
const press = (name: string | RegExp) =>
  fireEvent.press(screen.getByRole("button", { name }));

let alertSpy: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  mockReplies = {};
  mockCalls.length = 0;
  mockParams = {};
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});
afterEach(() => alertSpy.mockRestore());

import BadgesScreen from "../../../app/rewards/badges";
import RewardsScreen from "../../../app/rewards/index";
import LeaderboardScreen from "../../../app/rewards/leaderboard";
import QuestsScreen from "../../../app/rewards/quests";
import { useGamificationStore } from "../../store/gamificationStore";

const PROGRESS = "GET /gamification/progress";
const CHECK_IN = "POST /gamification/progress";
const BADGES = "GET /gamification/badges";
const QUESTS = "GET /gamification/quests";
const CLAIM = "POST /gamification/quests";
const BOARD = "GET /gamification/leaderboard";

const progress = {
  xp: { current: 700, toNextLevel: 300, totalEarned: 700 },
  level: { current: 4, title: "Planner", progress: 40 },
  streak: { days: 3, multiplier: 1.5, longestStreak: 9 },
};
const badge = (over = {}) => ({
  id: "b1",
  code: "first",
  name: "First budget",
  description: "Create a budget",
  icon: "",
  category: "budget",
  rarity: "rare",
  xpReward: 50,
  ...over,
});
const badges = {
  earned: [{ id: "u1", badgeId: "b1", badge: badge(), earnedAt: "2026-05-02T10:00:00Z" }],
  inProgress: [
    { id: "p1", badge: badge({ id: "b2", name: "Saver", category: "savings" }), progressPercent: 30 },
  ],
  locked: [badge({ id: "b3", name: "Helper", category: "community", rarity: "" })],
};
const quest = (id: string, over = {}) => ({
  questId: id,
  quest: { id, name: `Quest ${id}`, description: "Do it", xpReward: 20 },
  isCompleted: false,
  progressValue: 0,
  ...over,
});
const quests = {
  today: [
    quest("a", { progressValue: 40 }),
    quest("b", { progressValue: 100 }),
    quest("c", { progressValue: 100, isCompleted: true }),
  ],
  completedToday: 1,
  totalToday: 3,
  availableXp: 40,
};

beforeEach(() => {
  useGamificationStore.getState().resetStore();
  mockReplies = {
    [PROGRESS]: ok(progress),
    [CHECK_IN]: ok({ streak: {}, xpEarned: 10, levelUp: false }),
    [BADGES]: ok(badges),
    [QUESTS]: ok(quests),
  };
});

const checkIns = () =>
  mockCalls.filter(({ method, path }) => `${method} ${path}` === CHECK_IN);

describe("Rewards home", () => {
  it("shows the level, streak, quests and badges the API returned", async () => {
    render(<RewardsScreen />);
    expect(await screen.findByText("Level 4, Planner")).toBeTruthy();
    expect(screen.getByLabelText("Level 4. 300 XP to next level").props.accessibilityValue).toEqual(
      { min: 0, max: 100, now: 40 },
    );
    expect(screen.getByLabelText("Streak: 3 days. 1.5x XP. Best: 9")).toBeTruthy();
    expect(await screen.findByText("Earned May 2, 2026. Rare. 50 XP")).toBeTruthy();
    expect(screen.getByText("Quest a")).toBeTruthy();
    press("See all quests");
    press("See all badges");
    press("Leaderboard");
    expect(mockRouter.push.mock.calls.flat()).toEqual([
      "/rewards/quests",
      "/rewards/badges",
      "/rewards/leaderboard",
    ]);
  });

  it("checks in once a day, however often the screen opens", async () => {
    render(<RewardsScreen />);
    await waitFor(() => expect(checkIns()).toHaveLength(1));
    await waitFor(() =>
      expect(useGamificationStore.getState().isUpdatingStreak).toBe(false),
    );
    screen.unmount();
    render(<RewardsScreen />);
    expect(await screen.findByText("Level 4, Planner")).toBeTruthy();
    await act(async () => undefined);
    expect(checkIns()).toHaveLength(1);
  });

  it("reports each failed section and retries", async () => {
    mockReplies = {
      [PROGRESS]: failed,
      [CHECK_IN]: failed,
      [BADGES]: failed,
      [QUESTS]: failed,
    };
    render(<RewardsScreen />);
    expect(await screen.findByText("Your level could not be loaded.")).toBeTruthy();
    expect(screen.getByText("Today's quests could not be loaded.")).toBeTruthy();
    expect(screen.getByText("Your badges could not be loaded.")).toBeTruthy();
    expect(useGamificationStore.getState().lastCheckInDay).toBeNull();
    mockReplies = {
      [PROGRESS]: ok(progress),
      [BADGES]: ok({}),
      [QUESTS]: ok({ today: [] }),
    };
    for (const button of screen.getAllByText("Try Again")) {
      fireEvent.press(button);
    }
    expect(await screen.findByText("Level 4, Planner")).toBeTruthy();
    // An empty list is not "all quests completed".
    expect(await screen.findByText("There are no quests today.")).toBeTruthy();
    expect(screen.getByText("You have not earned a badge yet.")).toBeTruthy();
  });

  it("keeps the last figures when an update fails, and says so", async () => {
    useGamificationStore.setState({ progress });
    mockReplies[PROGRESS] = failed;
    render(<RewardsScreen />);
    expect(await screen.findByText(/These are the last figures loaded/)).toBeTruthy();
    expect(screen.getByText("Level 4, Planner")).toBeTruthy();
    mockReplies[PROGRESS] = ok(progress);
    press("Try Again");
    await waitFor(() => expect(screen.queryByText(/last figures/)).toBeNull());
  });

  it("says when a claim fails", async () => {
    mockReplies[CLAIM] = failed;
    render(<RewardsScreen />);
    fireEvent.press(await screen.findByLabelText("Claim XP for Quest b"));
    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith("Not claimed", expect.any(String)),
    );
  });
});

describe("Quests", () => {
  it("offers a claim only on a finished, unclaimed quest", async () => {
    render(<QuestsScreen />);
    expect(screen.getByLabelText("Loading today's quests")).toBeTruthy();
    expect(
      await screen.findByText("1 of 3 completed today. 40 XP left to earn."),
    ).toBeTruthy();
    expect(screen.getByText("40% done")).toBeTruthy();
    expect(screen.getAllByText("Claim XP")).toHaveLength(1);
    // The multiplier pays 30 for a 20 XP quest; only quest a's 20 remains.
    mockReplies[CLAIM] = ok({ success: true, xpEarned: 30 });
    press("Claim XP for Quest b");
    expect(
      await screen.findByText("2 of 3 completed today. 20 XP left to earn."),
    ).toBeTruthy();
    expect(screen.getAllByText("Completed today")).toHaveLength(2);
  });

  it("says when a claim fails", async () => {
    mockReplies[CLAIM] = failed;
    render(<QuestsScreen />);
    fireEvent.press(await screen.findByLabelText("Claim XP for Quest b"));
    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
  });

  it("does not show yesterday's stored quests as today's", () => {
    mockReplies[QUESTS] = pending();
    useGamificationStore.setState({
      quests: quests.today as never,
      lastQuestsFetch: "2020-01-01T10:00:00.000Z",
    });
    render(<QuestsScreen />);
    expect(screen.getByLabelText("Loading today's quests")).toBeTruthy();
    expect(screen.queryByText("Completed today")).toBeNull();
  });

  it("covers failure, retry, refresh and no quests", async () => {
    mockReplies[QUESTS] = failed;
    render(<QuestsScreen />);
    expect(await screen.findByText("Today's quests could not be loaded.")).toBeTruthy();
    mockReplies[QUESTS] = ok({ today: [] });
    press("Try Again");
    expect(await screen.findByText("There are no quests today.")).toBeTruthy();
    mockReplies[QUESTS] = ok(quests);
    await act(async () =>
      screen.UNSAFE_getByType("RCTScrollView" as never).props.refreshControl.props.onRefresh(),
    );
    expect(screen.getByText("Quest a")).toBeTruthy();
  });
});

describe("Badges", () => {
  it("groups badges by real status and filters by category", async () => {
    render(<BadgesScreen />);
    expect(await screen.findByText("1 of 3 earned")).toBeTruthy();
    expect(screen.getByText("30% done. Rare. 50 XP")).toBeTruthy();
    expect(screen.getByText("Locked. 50 XP")).toBeTruthy();
    press("Savings");
    expect(screen.getByRole("button", { name: "Savings", selected: true })).toBeTruthy();
    expect(screen.queryByText("First budget")).toBeNull();
    expect(screen.getByText("Saver")).toBeTruthy();
    press("All");
    expect(screen.getByText("First budget")).toBeTruthy();
  });

  it("covers failure, retry, refresh and no badges", async () => {
    mockReplies[BADGES] = failed;
    render(<BadgesScreen />);
    expect(await screen.findByText("Your badges could not be loaded.")).toBeTruthy();
    mockReplies[BADGES] = ok({});
    press("Try Again");
    expect(await screen.findByText("There are no badges to earn yet.")).toBeTruthy();
    mockReplies[BADGES] = ok(badges);
    await act(async () =>
      screen.UNSAFE_getByType("RCTScrollView" as never).props.refreshControl.props.onRefresh(),
    );
    expect(screen.getByText("Saver")).toBeTruthy();
  });
});

describe("Leaderboard", () => {
  it("says nobody is ranked rather than inventing people", async () => {
    mockReplies[BOARD] = ok({ type: "weekly_xp", entries: [], pending: true });
    render(<LeaderboardScreen />);
    expect(screen.getByLabelText("Loading the leaderboard")).toBeTruthy();
    expect(await screen.findByText("No rankings yet")).toBeTruthy();
    press("View daily quests");
    expect(mockRouter.push).toHaveBeenCalledWith("/rewards/quests");
  });

  it("shows ranked people and the user's own place", async () => {
    mockReplies[BOARD] = ok({
      type: "weekly_xp",
      entries: [
        { rank: 1, userId: "x", displayName: "Sam", value: 1200 },
        { rank: 2, userId: "me", displayName: "Lee", value: 900, isCurrentUser: true },
      ],
      userRank: 2,
      userPercentile: 0,
    });
    render(<LeaderboardScreen />);
    expect(await screen.findByText("Your rank: 2")).toBeTruthy();
    expect(screen.getByText("0% of ranked people are below you")).toBeTruthy();
    expect(screen.getByText("2. Lee (you)")).toBeTruthy();

    mockReplies[BOARD] = ok({
      type: "streak",
      entries: [
        { rank: 1, userId: "x", displayName: "Sam", value: 5 },
        { rank: 2, userId: "y", displayName: "Kim", value: 1 },
      ],
    });
    press("Streak");
    expect(await screen.findByText("5 days")).toBeTruthy();
    expect(screen.getByText("1 day")).toBeTruthy();
    expect(screen.getByText("You are not ranked for this period.")).toBeTruthy();
  });

  it("reports a failure, retries and refreshes", async () => {
    mockReplies[BOARD] = failed;
    render(<LeaderboardScreen />);
    expect(await screen.findByText("The leaderboard could not be loaded.")).toBeTruthy();
    mockReplies[BOARD] = ok({ type: "weekly_xp", entries: [] });
    press("Try Again");
    expect(await screen.findByText("No rankings yet")).toBeTruthy();
    const before = mockCalls.length;
    await act(async () =>
      screen.UNSAFE_getByType("RCTScrollView" as never).props.refreshControl.props.onRefresh(),
    );
    expect(mockCalls.length).toBe(before + 1);
  });
});
