import {
  render,
  screen,
  waitFor,
  fireEvent,
  within,
} from "@testing-library/react";
import AIGoalsOptimizer from "../AIGoalsOptimizer";

const mockUser = { id: "user-1", email: "test@test.com" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser }),
}));

const mockError = jest.fn();
const mockSuccess = jest.fn();
const mockToast = { error: mockError, success: mockSuccess };
jest.mock("@/components/ui/Toast", () => ({
  useToast: () => mockToast,
}));

/**
 * Mirrors the server's contract. `confidence`, `probability` and `riskFactors`
 * are gone: the route can divide a remaining balance by a contribution, but it
 * has no basis for attaching a likelihood to the result.
 */
const mockData = {
  data: {
    autoSaveEnabled: true,
    autoSaveRules: [
      {
        id: "goal-1",
        name: "Emergency Fund",
        linkedGoalId: "goal-1",
        linkedGoalName: "Emergency Fund",
        monthlyAmount: 200,
      },
    ],
    totalAutoSavings: 200,
    optimizations: [
      {
        goalId: "goal-1",
        goalName: "Emergency Fund",
        currentContribution: 200,
        requiredContribution: 350,
        projectedCompletion: "2028-06-01T00:00:00.000Z",
        targetDate: "2027-06-01T00:00:00.000Z",
        monthsAtCurrentRate: 21,
        monthsBehind: 9,
      },
    ],
    behindSchedule: [
      {
        goalId: "goal-1",
        goalName: "Emergency Fund",
        monthsBehind: 9,
        requiredContribution: 350,
      },
    ],
  },
};

describe("AIGoalsOptimizer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders loading skeleton initially", () => {
    global.fetch = jest.fn(() => new Promise(() => {})) as jest.Mock;

    render(<AIGoalsOptimizer />);
    expect(document.querySelector(".animate-pulse")).toBeInTheDocument();
  });

  it("renders null when data is null", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 500 }),
    ) as jest.Mock;

    const { container } = render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(container.innerHTML).toBe("");
    });
  });

  it("displays optimizer data after loading", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockData),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(screen.getByText("AI Goals Optimizer")).toBeInTheDocument();
    });

    expect(screen.getAllByText("$200").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Actively saving")).toBeInTheDocument();
  });

  /**
   * A goal that is behind schedule appears in all three panels — its auto-save
   * rule, its projection, and the behind-schedule list — so every query below
   * is scoped to one region. An unscoped `getByText("Emergency Fund")` is
   * ambiguous by design, not by accident.
   */
  const regionFor = (name: string) => within(screen.getByRole("region", { name }));

  it("displays auto-save rules", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockData),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: "Active Auto-Save Rules" }),
      ).toBeInTheDocument();
    });

    const rules = regionFor("Active Auto-Save Rules");
    expect(rules.getByText("Emergency Fund")).toBeInTheDocument();
    // The amount the user configured, not an "estimated savings" figure.
    expect(rules.getByText("$200")).toBeInTheDocument();
  });

  it("displays goal optimizations", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockData),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: "Goal Optimization Recommendations" }),
      ).toBeInTheDocument();
    });

    const opt = regionFor("Goal Optimization Recommendations");
    expect(opt.getByText("Emergency Fund")).toBeInTheDocument();
    // $200/mo against a $350/mo requirement, stated as both figures rather
    // than a single "recommended" number with no basis shown.
    expect(opt.getByText("$200/mo")).toBeInTheDocument();
    expect(opt.getByText("$350/mo")).toBeInTheDocument();
    expect(
      opt.getByText("9 months late at the current contribution."),
    ).toBeInTheDocument();
  });

  it("states how far behind a goal is, without a probability", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockData),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: "Behind the target date" }),
      ).toBeInTheDocument();
    });

    const behind = regionFor("Behind the target date");
    expect(behind.getByText("Emergency Fund")).toBeInTheDocument();
    expect(
      behind.getByText(
        "9 months late at the current contribution — $350/mo would hit it.",
      ),
    ).toBeInTheDocument();

    // The removed fabrication. This panel used to show an 85% chance of
    // achieving the goal and risk factors like "Irregular income patterns",
    // neither of which any data supported. If either returns, this fails.
    expect(screen.queryByText(/probability/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/% confidence/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Risk:/)).not.toBeInTheDocument();
  });

  it("toggles collapse/expand", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockData),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(screen.getByText("AI Goals Optimizer")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Collapse"));
    expect(screen.queryAllByText("Emergency Fund")).toHaveLength(0);

    fireEvent.click(screen.getByText("Expand"));
    // Three panels, one goal: the rule, the projection, the behind-schedule row.
    expect(screen.getAllByText("Emergency Fund")).toHaveLength(3);
  });

  /**
   * Every nullable field at once. These are the states the honest contract
   * introduced: the route returns null where it cannot compute a figure, and
   * the screen has to say so rather than printing a zero, a dash with no
   * meaning, or an empty panel that reads as "nothing to do here".
   */
  const unknownsData = {
    data: {
      autoSaveEnabled: true,
      totalAutoSavings: 0,
      autoSaveRules: [
        {
          id: "goal-9",
          name: "Down Payment",
          linkedGoalId: "goal-9",
          linkedGoalName: "Down Payment",
          monthlyAmount: null,
        },
      ],
      optimizations: [
        {
          goalId: "goal-9",
          goalName: "Down Payment",
          currentContribution: null,
          requiredContribution: null,
          projectedCompletion: null,
          targetDate: null,
          monthsAtCurrentRate: null,
          monthsBehind: null,
        },
      ],
      behindSchedule: [
        {
          goalId: "goal-9",
          goalName: "Down Payment",
          monthsBehind: 1,
          requiredContribution: null,
        },
      ],
    },
  };

  it("says what it does not know instead of printing a zero", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(unknownsData),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: "Goal Optimization Recommendations" }),
      ).toBeInTheDocument();
    });

    const opt = regionFor("Goal Optimization Recommendations");
    expect(opt.getByText("nothing set up")).toBeInTheDocument();
    expect(opt.getByText("no target date set")).toBeInTheDocument();
    expect(opt.getByText("not on track to complete")).toBeInTheDocument();
    expect(opt.getByText("—")).toBeInTheDocument();

    // An unset auto-save amount is a dash. The total below it is genuinely
    // $0 — nothing is configured — so that one is a number, not a gap.
    expect(regionFor("Active Auto-Save Rules").getByText("—")).toBeInTheDocument();
    expect(screen.getByText("$0")).toBeInTheDocument();
  });

  it("says neither behind nor on track when there is no date to judge", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(unknownsData),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: "Goal Optimization Recommendations" }),
      ).toBeInTheDocument();
    });

    // monthsBehind is null, so neither verdict may be asserted.
    const opt = regionFor("Goal Optimization Recommendations");
    expect(opt.queryByText(/late at the current contribution/)).not.toBeInTheDocument();
    expect(
      opt.queryByText("On track to reach the target on time."),
    ).not.toBeInTheDocument();
  });

  it("writes one month in the singular, and drops the amount it lacks", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(unknownsData),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: "Behind the target date" }),
      ).toBeInTheDocument();
    });

    expect(
      regionFor("Behind the target date").getByText(
        "1 month late at the current contribution.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the on-track verdict for a goal arriving before its date", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            data: {
              ...mockData.data,
              optimizations: [
                { ...mockData.data.optimizations[0], monthsBehind: -4 },
              ],
              behindSchedule: [],
            },
          }),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(
        screen.getByText("On track to reach the target on time."),
      ).toBeInTheDocument();
    });

    // With nothing behind, that panel is absent rather than empty.
    expect(
      screen.queryByRole("region", { name: "Behind the target date" }),
    ).not.toBeInTheDocument();
  });

  /**
   * The route answers HTTP 200 with `degraded: true` when its own read failed.
   * Rendering that payload normally would show "Auto-Save: Not enabled, $0, no
   * goals" — a confident description of an account nobody read.
   */
  it("refuses to render a failed read as an account with no goals", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            degraded: true,
            success: true,
            data: {
              autoSaveEnabled: false,
              totalAutoSavings: 0,
              autoSaveRules: [],
              optimizations: [],
              behindSchedule: [],
            },
            _meta: { fallback: true },
          }),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(screen.getByText(/could not be loaded/i)).toBeInTheDocument();
    });

    // None of the zeroes may reach the screen.
    expect(screen.queryByText("$0")).not.toBeInTheDocument();
    expect(screen.queryByText("Not enabled")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Active Auto-Save Rules" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /try again/i }),
    ).toBeInTheDocument();
  });

  it("retries the read from the degraded state", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ degraded: true, data: null }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockData),
      });
    global.fetch = fetchMock as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /try again/i }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /try again/i }));

    await waitFor(() => {
      expect(screen.getByText("AI Goals Optimizer")).toBeInTheDocument();
    });
    expect(screen.queryByText(/could not be loaded/i)).not.toBeInTheDocument();
  });

  it("says nothing is going in rather than '0 months late'", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            data: {
              ...unknownsData.data,
              behindSchedule: [
                {
                  goalId: "goal-9",
                  goalName: "Down Payment",
                  monthsBehind: null,
                  requiredContribution: 400,
                },
              ],
            },
          }),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: "Behind the target date" }),
      ).toBeInTheDocument();
    });

    expect(
      regionFor("Behind the target date").getByText(
        "Nothing is being contributed — $400/mo would hit it.",
      ),
    ).toBeInTheDocument();
  });

  it("shows cents on an amount that has them, and none on one that does not", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            data: {
              ...mockData.data,
              totalAutoSavings: 217.4,
              autoSaveRules: [
                { ...mockData.data.autoSaveRules[0], monthlyAmount: 217.4 },
              ],
            },
          }),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: "Active Auto-Save Rules" }),
      ).toBeInTheDocument();
    });

    // A $50 weekly rule is $217.40 a month. Rounding it to "$217" understates
    // a figure the user may budget against.
    expect(
      regionFor("Active Auto-Save Rules").getByText("$217.40"),
    ).toBeInTheDocument();
    // The whole-dollar target keeps no trailing ".00".
    expect(
      regionFor("Goal Optimization Recommendations").getByText("$350/mo"),
    ).toBeInTheDocument();
  });

  it("does not paint its buttons as an opaque white block", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockData),
      }),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(screen.getByText("AI Goals Optimizer")).toBeInTheDocument();
    });

    // Both of these shipped as white-on-white: present, clickable, invisible.
    // The card sets `text-white`, so an opaque `bg-white` hides the label; the
    // translucent overlay is the design this card was written with. The same
    // defect was found on 21 elements including the landing-page CTAs, so the
    // general rule lives in eslint-rules/no-invisible-on-white.js — this only
    // pins the two buttons on this card.
    for (const name of [/collapse/i, /refresh/i]) {
      const tokens = screen
        .getByRole("button", { name })
        .className.split(/\s+/);
      expect(tokens).not.toContain("bg-white");
      expect(tokens).toContain("bg-white/20");
    }
  });

  it("calls toast.error when fetch fails", async () => {
    global.fetch = jest.fn(() =>
      Promise.reject(new Error("Network error")),
    ) as jest.Mock;

    render(<AIGoalsOptimizer />);

    await waitFor(() => {
      expect(mockError).toHaveBeenCalledWith(
        "Failed to load AI recommendations",
        "Please try again later",
      );
    });
  });
});
