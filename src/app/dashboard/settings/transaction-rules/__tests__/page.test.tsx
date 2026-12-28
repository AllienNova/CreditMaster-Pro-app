import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import TransactionRulesPage from "../page";

const mockFetch = jest.fn();
const rule = (over: Record<string, unknown>) => ({
  id: "r1",
  name: "Coffee",
  description: "Cafes",
  conditions: [
    { type: "merchant_contains", value: "cafe" },
    { type: "amount_less_than", value: 20 },
  ],
  conditionLogic: "AND",
  actions: [{ type: "mark_tax_deductible", value: false }],
  isActive: true,
  priority: 0,
  ...over,
});
const RULES = [rule({}), rule({ id: "r2", name: "Rent", isActive: false })];

/** Reads always succeed; writes answer as told. */
function serve(rules: unknown[], write: () => Promise<{ ok: boolean }>) {
  mockFetch.mockImplementation(async (_url: string, init?: RequestInit) =>
    init?.method
      ? write()
      : { ok: true, json: async () => ({ data: { rules } }) },
  );
}
const accepted = async () => ({ ok: true });
const refused = async () => ({ ok: false });
const offline = async () => {
  throw new Error("offline");
};
const writes = () =>
  mockFetch.mock.calls
    .filter(([, init]) => init?.method)
    .map(([url, init]) => ({
      url: String(url).replace("/api/financial/transaction-rules", ""),
      method: init.method,
      body: init.body ? JSON.parse(init.body) : undefined,
    }));

beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe("Transaction rules", () => {
  it("shows stored rules and makes no claim that they run", async () => {
    serve(RULES, accepted);
    render(<TransactionRulesPage />);
    expect(
      await screen.findByRole("heading", { level: 2, name: "Coffee" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/not applied to your transactions yet/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/matched/i)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Rent is off" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("saves toggle, delete and order on the server", async () => {
    serve(RULES, accepted);
    render(<TransactionRulesPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Coffee is on" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    fireEvent.click(await screen.findByRole("button", { name: "Delete Rent" }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    fireEvent.click(await screen.findByRole("button", { name: "Move Rent up" }));
    await waitFor(() => expect(writes()).toHaveLength(4));
    fireEvent.click(
      await screen.findByRole("button", { name: "Move Coffee down" }),
    );
    await waitFor(() => expect(writes()).toHaveLength(6));

    expect(writes().slice(0, 4)).toEqual([
      { url: "/r1", method: "PATCH", body: { isActive: false } },
      { url: "/r2", method: "DELETE", body: undefined },
      { url: "/r2", method: "PATCH", body: { priority: 0 } },
      { url: "/r1", method: "PATCH", body: { priority: 1 } },
    ]);
  });

  it.each([
    ["Coffee is on", "We could not change that rule."],
    ["Delete Rent", "We could not delete that rule."],
    ["Move Rent up", "We could not reorder those rules."],
  ])("says so when %s is refused or the connection drops", async (name, message) => {
    serve(RULES, refused);
    const { unmount } = render(<TransactionRulesPage />);
    fireEvent.click(await screen.findByRole("button", { name }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    unmount();

    serve(RULES, offline);
    render(<TransactionRulesPage />);
    fireEvent.click(await screen.findByRole("button", { name }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("saves the choice each control shows", async () => {
    serve(RULES, accepted);
    render(<TransactionRulesPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit Coffee" }));

    fireEvent.change(screen.getByLabelText("Condition 1 type"), {
      target: { value: "category_equals" },
    });
    expect(screen.getByLabelText("Condition 1 category")).toHaveValue(
      "Food & Dining",
    );
    fireEvent.change(screen.getByLabelText("Condition 1 category"), {
      target: { value: "Travel" },
    });
    fireEvent.change(screen.getByLabelText("Condition 2 value"), {
      target: { value: "35" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add condition" }));
    fireEvent.click(screen.getByLabelText("Remove condition 3"));
    fireEvent.change(screen.getByLabelText("Match all or any condition"), {
      target: { value: "OR" },
    });

    fireEvent.change(screen.getByLabelText("Action 1 tax deductible"), {
      target: { value: "true" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add action" }));
    fireEvent.change(screen.getByLabelText("Action 2 value"), {
      target: { value: "trip" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add action" }));
    fireEvent.click(screen.getByLabelText("Remove action 3"));
    fireEvent.click(screen.getByRole("button", { name: "Update Rule" }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      url: "/r1",
      method: "PATCH",
      body: {
        conditionLogic: "OR",
        conditions: [
          { type: "category_equals", value: "Travel" },
          { type: "amount_less_than", value: 35 },
        ],
        actions: [
          { type: "mark_tax_deductible", value: true },
          { type: "add_tag", value: "trip" },
        ],
      },
    });
  });

  it("keeps an unsaved rule open when the save fails", async () => {
    serve(RULES, offline);
    render(<TransactionRulesPage />);
    fireEvent.click(await screen.findByRole("button", { name: /new rule|create rule|add rule/i }));
    fireEvent.change(screen.getByLabelText(/Rule Name/), {
      target: { value: "Travel" },
    });
    fireEvent.change(screen.getByLabelText("Description (optional)"), {
      target: { value: "Trips" },
    });
    for (const type of ["mark_tax_deductible", "set_category"]) {
      fireEvent.change(screen.getByLabelText("Action 1 type"), {
        target: { value: type },
      });
    }
    fireEvent.change(screen.getByLabelText("Action 1 category"), {
      target: { value: "Travel" },
    });
    fireEvent.change(screen.getByLabelText("Condition 1 value"), {
      target: { value: "air" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Rule" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not save that rule. Nothing has changed.",
    );
    expect(screen.getByLabelText(/Rule Name/)).toHaveValue("Travel");
    expect(writes()[0]).toMatchObject({
      method: "POST",
      body: { priority: 2, actions: [{ type: "set_category", value: "Travel" }] },
    });
  });

  it("does not show a failed load as no rules", async () => {
    mockFetch.mockResolvedValue({ ok: false });
    render(<TransactionRulesPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load your rules.",
    );
    serve(RULES, accepted);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Coffee")).toBeInTheDocument();
  });
});
