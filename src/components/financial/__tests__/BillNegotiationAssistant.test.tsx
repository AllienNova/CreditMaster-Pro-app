import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import BillNegotiationAssistant from "../BillNegotiationAssistant";

const mockUser = { id: "user-1", email: "test@test.com" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));
const mockToast = { error: jest.fn(), success: jest.fn() };
jest.mock("@/components/ui/Toast", () => ({ useToast: () => mockToast }));

const negotiation = {
  id: "n1",
  merchantName: "Internet Service",
  currentAmount: 120,
  targetAmount: 90,
  actualSavings: 30,
  negotiationType: "rate_reduction",
  status: "awaiting_response",
  attemptHistory: [{ id: "a1" }],
  scripts: {
    phoneScript:
      "I pay $120/month. I've seen that AT&T Fiber is offering similar service for $55/month. Can you do $90?",
    emailScript: "Email body",
    chatScript: "Chat body",
    retentionScript: "Retention body",
  },
  talkingPoints: [
    "Mention your loyalty and payment history",
    "Your rate is above market average ($65)",
    "Competitor rates start at $30",
    "Potential savings: $90/month",
  ],
  comparisonData: { competitors: [{ provider: "AT&T Fiber", rate: 55 }] },
  contactInfo: {
    phone: "1-800-555-0100",
    retentionDepartment: "Retention",
    bestTimeToCall: "Weekday mornings",
    tips: ["Say something"],
  },
};

const summary = {
  totalSavings: 104.2,
  monthlySavings: 104.2,
  successRate: 75,
  completedNegotiations: 4,
  activeNegotiations: 2,
  recentSuccesses: [negotiation],
  topOpportunities: [
    {
      billId: "bill-1",
      merchantName: "Internet Service",
      category: "internet",
      currentAmount: 120,
      potentialSavings: 77.77,
      confidence: 80,
      reason: "Your rate is above the market average of $65",
      suggestedApproach: "price_match",
    },
  ],
};

function respondWith(
  overrides: Partial<typeof summary> = {},
  negotiations: unknown[] = [negotiation],
) {
  global.fetch = jest.fn((url: string, init?: RequestInit) =>
    Promise.resolve({
      ok: true,
      json: async () => {
        if (init?.method === "POST") return { negotiation };
        return url.includes("view=active")
          ? { negotiations }
          : { summary: { ...summary, ...overrides }, insights: [] };
      },
    }),
  ) as jest.Mock;
}

const failEverything = () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 });
};
const open = async (tab: string) =>
  fireEvent.click(await screen.findByRole("button", { name: tab }));

function lastPostBody() {
  const calls = (global.fetch as jest.Mock).mock.calls;
  const post = calls.filter(([, init]) => init?.method === "POST").pop();
  return JSON.parse(post[1].body);
}

describe("BillNegotiationAssistant", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  it("announces that it is loading", () => {
    global.fetch = jest.fn(() => new Promise(() => {})) as jest.Mock;
    render(<BillNegotiationAssistant />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("shows a failed load as an error, never as $0 saved", async () => {
    failEverything();
    render(<BillNegotiationAssistant />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your negotiations could not be loaded.",
    );
    expect(screen.queryByText("$0.00")).not.toBeInTheDocument();

    respondWith();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("$104.20")).toBeInTheDocument();
  });

  it("shows recorded results", async () => {
    respondWith();
    render(<BillNegotiationAssistant />);
    expect(await screen.findByText("75%")).toBeInTheDocument();
    expect(screen.getByText("$120.00 to $90.00")).toBeInTheDocument();
  });

  it("gives no success rate before anything is completed", async () => {
    respondWith({
      successRate: 0,
      completedNegotiations: 0,
      recentSuccesses: [],
    });
    render(<BillNegotiationAssistant />);
    expect(await screen.findByText("No results yet")).toBeInTheDocument();
    expect(screen.getByText("None recorded yet.")).toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
  });

  it("shows no savings, confidence or market figure for a bill", async () => {
    respondWith();
    render(<BillNegotiationAssistant />);
    await open("Bills to ask about");
    expect(screen.getByText("You pay $120.00")).toBeInTheDocument();
    expect(
      screen.queryByText(/77\.77|80%|market average/),
    ).not.toBeInTheDocument();
  });

  it("links to bills when there are none to ask about", async () => {
    respondWith({ topOpportunities: [] });
    render(<BillNegotiationAssistant />);
    await open("Bills to ask about");
    expect(
      screen.getByRole("link", { name: "Go to your bills" }),
    ).toHaveAttribute("href", "/financial/bills");
  });

  it("uses the target the person enters", async () => {
    respondWith();
    render(<BillNegotiationAssistant />);
    await open("Bills to ask about");
    fireEvent.click(screen.getByRole("button", { name: "Prepare to ask" }));
    const save = screen.getByRole("button", { name: "Write my scripts" });
    expect(save).toBeDisabled();
    fireEvent.change(
      screen.getByLabelText("What would you like to pay instead?"),
      { target: { value: "95" } },
    );
    fireEvent.click(screen.getByLabelText(/Loyalty Discount/));
    fireEvent.click(save);
    await waitFor(() => expect(mockToast.success).toHaveBeenCalled());
    expect(lastPostBody()).toEqual({
      billId: "bill-1",
      negotiationType: "loyalty_discount",
      targetAmount: 95,
    });
  });

  it("keeps the dialog open when starting fails", async () => {
    respondWith();
    render(<BillNegotiationAssistant />);
    await open("Bills to ask about");
    fireEvent.click(screen.getByRole("button", { name: "Prepare to ask" }));
    fireEvent.change(
      screen.getByLabelText("What would you like to pay instead?"),
      { target: { value: "95" } },
    );
    failEverything();
    fireEvent.click(screen.getByRole("button", { name: "Write my scripts" }));
    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith(
        "Failed to start negotiation",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says when nothing is in progress", async () => {
    respondWith({}, []);
    render(<BillNegotiationAssistant />);
    await open("In progress");
    expect(screen.getByText("No active negotiations.")).toBeInTheDocument();
  });

  describe("scripts", () => {
    async function openScripts() {
      respondWith();
      render(<BillNegotiationAssistant />);
      await open("In progress");
      fireEvent.click(screen.getByRole("button", { name: /Internet Service/ }));
    }

    it("never has the customer quote an offer they did not receive", async () => {
      await openScripts();
      expect(
        screen.getByText(
          /\[COMPETITOR YOU CHECKED\] is offering similar service for \[THEIR PRICE\]\/month/,
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/AT&T|\$55/)).not.toBeInTheDocument();
      expect(screen.getByText(/Can you do \$90/)).toBeInTheDocument();
      expect(
        screen.getByText("Mention your loyalty and payment history"),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/market average|Competitor rates|Potential savings/),
      ).not.toBeInTheDocument();
    });

    it("switches and copies scripts", async () => {
      const writeText = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText },
        configurable: true,
      });
      await openScripts();
      fireEvent.click(screen.getByRole("button", { name: "Email" }));
      fireEvent.click(screen.getByRole("button", { name: "Copy Script" }));
      expect(writeText).toHaveBeenCalledWith("Email body");
    });

    async function submitAttempt() {
      fireEvent.click(
        screen.getByRole("button", { name: "Record how it went" }),
      );
      fireEvent.change(screen.getByLabelText("Method"), {
        target: { value: "chat" },
      });
      fireEvent.change(screen.getByLabelText("Outcome"), {
        target: { value: "success" },
      });
      fireEvent.change(screen.getByLabelText("New Monthly Amount"), {
        target: { value: "90" },
      });
      fireEvent.change(screen.getByLabelText("Notes"), {
        target: { value: "Agreed" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    }

    it("records an attempt", async () => {
      await openScripts();
      await submitAttempt();
      await waitFor(() =>
        expect(mockToast.success).toHaveBeenCalledWith("Attempt recorded."),
      );
      expect(lastPostBody()).toEqual({
        method: "chat",
        outcome: "success",
        offeredAmount: 90,
        notes: "Agreed",
      });
    });

    it("says when an attempt could not be recorded", async () => {
      await openScripts();
      failEverything();
      await submitAttempt();
      await waitFor(() =>
        expect(mockToast.error).toHaveBeenCalledWith(
          "Failed to record attempt",
        ),
      );
    });
  });
});
