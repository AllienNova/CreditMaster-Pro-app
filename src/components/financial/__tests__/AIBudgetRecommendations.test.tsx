import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AIBudgetRecommendations from "../AIBudgetRecommendations";

const mockUser = { id: "user-1" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser }),
}));

const suggestions = {
  data: [
    {
      id: "s1",
      category: "dining_out",
      currentAmount: 300,
      suggestedAmount: 420,
      reason: "You spent $410 of $300.",
      confidence: 0.85,
    },
  ],
};
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const respondWith = (...responses: unknown[]) => {
  const fetchMock = jest.fn();
  responses.forEach((response) => fetchMock.mockResolvedValueOnce(response));
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
};

describe("AIBudgetRecommendations", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  it("shows the current and suggested amounts without a confidence", async () => {
    respondWith(ok(suggestions));
    render(<AIBudgetRecommendations onApply={jest.fn()} />);
    expect(await screen.findByText("Now $300, suggested $420")).toBeInTheDocument();
    expect(screen.getByText("dining out")).toBeInTheDocument();
    expect(screen.queryByText(/85|confidence/i)).not.toBeInTheDocument();
  });

  it("applies the suggestions, then reads them again", async () => {
    const fetchMock = respondWith(ok(suggestions), ok({ data: [] }));
    const onApply = jest.fn().mockResolvedValue(undefined);
    render(<AIBudgetRecommendations onApply={onApply} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Apply all suggestions" }),
    );
    expect(await screen.findByText(/No suggestions right now/)).toBeInTheDocument();
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("says so when applying fails", async () => {
    respondWith(ok(suggestions));
    const onApply = jest.fn().mockRejectedValue(new Error("no"));
    render(<AIBudgetRecommendations onApply={onApply} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Apply all suggestions" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "could not be applied",
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Apply all suggestions" }),
      ).toBeEnabled(),
    );
  });

  it("shows an error and retries", async () => {
    respondWith({ ok: false, status: 500, json: async () => ({}) }, ok(suggestions));
    render(<AIBudgetRecommendations onApply={jest.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Budget suggestions could not be loaded.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Now $300, suggested $420")).toBeInTheDocument();
  });
});
