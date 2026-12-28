import { fireEvent, render, screen } from "@testing-library/react";
import ActionPlanManager from "../ActionPlanManager";

const mockUser = { id: "user-1" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser }),
}));

const plan = {
  id: "p1",
  title: "Pay down the card",
  description: "The card has your highest rate.",
  rationale: "Interest adds up fastest there.",
  priority: "high",
  timeframe: "short_term",
  actionSteps: [
    { id: "b", order: 2, title: "Set a payment", description: "" },
    { id: "a", order: 1, title: "Check the balance", description: "On the app" },
  ],
};

const respondWith = (...responses: unknown[]) => {
  const fetchMock = jest.fn();
  responses.forEach((response) => fetchMock.mockResolvedValueOnce(response));
  global.fetch = fetchMock as unknown as typeof fetch;
};
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

describe("ActionPlanManager", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  it("lists each recommendation with its steps in order", async () => {
    respondWith(ok({ recommendations: [plan] }));
    render(<ActionPlanManager />);
    expect(
      await screen.findByRole("heading", { name: "Pay down the card" }),
    ).toBeInTheDocument();
    expect(screen.getByText("High priority, Short term")).toBeInTheDocument();
    const first = screen.getByText("Check the balance");
    const second = screen.getByText("Set a payment");
    expect(
      first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("does not offer progress it cannot save", async () => {
    respondWith(ok({ recommendations: [plan] }));
    render(<ActionPlanManager />);
    await screen.findByText("Pay down the card");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/completed/i)).not.toBeInTheDocument();
  });

  it("shows a next action when there are no steps", async () => {
    respondWith(ok({ recommendations: [] }));
    render(<ActionPlanManager />);
    expect(await screen.findByText("No steps yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Link an account" })).toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    respondWith(
      { ok: false, status: 500, json: async () => ({}) },
      ok({ recommendations: [plan] }),
    );
    render(<ActionPlanManager />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your action plan could not be loaded.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Pay down the card")).toBeInTheDocument();
  });
});
