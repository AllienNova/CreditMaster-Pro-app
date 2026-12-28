import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import BudgetManagement from "../BudgetManagement";

let mockAuth: { user: { id: string } | null; loading: boolean };
const mockError = jest.fn();
const mockSuccess = jest.fn();
jest.mock("@/hooks/useAuth", () => ({ useAuth: () => mockAuth }));
jest.mock("@/components/ui", () => ({
  Modal: ({
    isOpen,
    title,
    children,
  }: {
    isOpen: boolean;
    title: string;
    children: React.ReactNode;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={title}>
        {children}
      </div>
    ) : null,
  ConfirmDialog: ({
    isOpen,
    title,
    onConfirm,
    isLoading,
  }: {
    isOpen: boolean;
    title: string;
    onConfirm: () => void;
    isLoading: boolean;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={title}>
        <button onClick={onConfirm} disabled={isLoading}>
          Confirm deletion
        </button>
      </div>
    ) : null,
  useToast: () => ({ error: mockError, success: mockSuccess }),
}));

const budget = {
  id: "budget-1",
  name: "Groceries",
  category: "groceries",
  budgetedAmount: 500,
  spentAmount: 350,
  period: "monthly",
  rolloverEnabled: false,
  rolloverAmount: 0,
  alertThreshold: 80,
  isActive: true,
};
let fetchMock: jest.Mock;
const response = (body: unknown, ok = true) =>
  ({ ok, json: async () => body }) as Response;
const list = (data: unknown[] = [budget]) => response({ success: true, data });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
const loaded = () => screen.findByRole("button", { name: "Edit Groceries" });
const openCreate = async () => {
  await loaded();
  fireEvent.click(screen.getByRole("button", { name: "Create Budget" }));
  return screen.getByRole("dialog", { name: "Create Budget" });
};
beforeEach(() => {
  jest.clearAllMocks();
  mockAuth = { user: { id: "owner-1" }, loading: false };
  fetchMock = jest.fn().mockResolvedValue(list());
  global.fetch = fetchMock;
});

describe("BudgetManagement", () => {
  it("waits for authentication before reading budgets", () => {
    mockAuth = { user: null, loading: true };
    render(<BudgetManagement />);
    expect(
      screen.getByRole("status", { name: "Loading budgets" }),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("shows a sign-in message without an endless spinner when signed out", () => {
    mockAuth = { user: null, loading: false };
    render(<BudgetManagement />);
    expect(screen.getByRole("status")).toHaveTextContent("Please sign in");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("renders canonical API amounts and bounded spending progress", async () => {
    render(<BudgetManagement />);
    await loaded();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/financial/budgets?activeOnly=true",
      expect.objectContaining({
        signal: expect.any(AbortSignal),
        cache: "no-store",
      }),
    );
    const progress = screen.getByRole("progressbar", {
      name: "Groceries spending",
    });
    expect(progress).toHaveAttribute("aria-valuenow", "70");
    expect(progress).toHaveAttribute(
      "aria-valuetext",
      "$350.00 spent of $500.00",
    );
    expect(screen.getByText("$150.00")).toBeInTheDocument();
  });
  it("keeps totals within the selected period and includes enabled rollover", async () => {
    fetchMock.mockResolvedValue(
      list([
        { ...budget, rolloverEnabled: true, rolloverAmount: 100 },
        {
          ...budget,
          id: "budget-2",
          name: "Travel",
          category: "travel",
          budgetedAmount: 1000,
          spentAmount: 100,
          period: "yearly",
        },
      ]),
    );
    render(<BudgetManagement />);
    await loaded();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "$350.00 spent of $600.00",
    );
    expect(
      screen.queryByRole("button", { name: "Edit Travel" }),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Budget period"), {
      target: { value: "yearly" },
    });
    expect(
      screen.queryByRole("button", { name: "Edit Groceries" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Edit Travel" }),
    ).toBeInTheDocument();
    expect(screen.getByText("$900.00")).toBeInTheDocument();
  });
  it("shows overspending without overflowing the progress bar", async () => {
    fetchMock.mockResolvedValue(list([{ ...budget, spentAmount: 750 }]));
    render(<BudgetManagement />);
    await loaded();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "100",
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "$750.00 spent of $500.00",
    );
    expect(screen.getByText(/\$250.00 over budget/)).toBeInTheDocument();
  });
  it.each([
    [
      "nested legacy payload",
      { success: true, data: { budgets: [budget] } },
      true,
    ],
    [
      "invalid amount",
      { success: true, data: [{ ...budget, budgetedAmount: null }] },
      true,
    ],
    ["duplicate identity", { success: true, data: [budget, budget] }, true],
    [
      "application failure",
      { success: false, error: "Database unavailable" },
      true,
    ],
    ["HTTP failure", { success: false, error: "Access denied" }, false],
  ])(
    "shows a retryable error for %s instead of fabricated totals",
    async (_name, body, ok) => {
      fetchMock.mockResolvedValueOnce(response(body, ok as boolean));
      render(<BudgetManagement />);
      await screen.findByRole("alert");
      expect(screen.queryByText("Total Available")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
      await loaded();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    },
  );
  it("offers creation when the API returns an empty list", async () => {
    fetchMock.mockResolvedValue(list([]));
    render(<BudgetManagement />);
    expect(
      await screen.findByRole("button", { name: "Create Your First Budget" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("persists canonical create fields and displays the saved period", async () => {
    fetchMock
      .mockResolvedValueOnce(list())
      .mockResolvedValueOnce(response({ success: true, data: budget }))
      .mockResolvedValueOnce(
        list([
          {
            ...budget,
            budgetedAmount: 125.25,
            period: "biweekly",
            alertThreshold: 0,
            rolloverEnabled: true,
          },
        ]),
      );
    render(<BudgetManagement />);
    const dialog = within(await openCreate());
    fireEvent.change(dialog.getByLabelText("Budget amount ($)"), {
      target: { value: "125.25" },
    });
    fireEvent.change(dialog.getByLabelText("Period"), {
      target: { value: "biweekly" },
    });
    fireEvent.change(dialog.getByLabelText("Alert threshold (%)"), {
      target: { value: "0" },
    });
    fireEvent.click(dialog.getByLabelText("Roll over unused funds"));
    fireEvent.click(dialog.getByRole("button", { name: "Save Budget" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const [url, options] = fetchMock.mock.calls[1];
    expect(url).toBe("/api/financial/budgets");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({
      name: "Groceries",
      category: "groceries",
      budgetedAmount: 125.25,
      period: "biweekly",
      alertThreshold: 0,
      rolloverEnabled: true,
    });
    await loaded();
    expect(screen.getByLabelText("Budget period")).toHaveValue("biweekly");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mockSuccess).toHaveBeenCalledTimes(1);
  });
  it("updates the stored amount and refreshes the canonical response", async () => {
    fetchMock
      .mockResolvedValueOnce(list())
      .mockResolvedValueOnce(response({ success: true }))
      .mockResolvedValueOnce(list([{ ...budget, budgetedAmount: 600 }]));
    render(<BudgetManagement />);
    fireEvent.click(await loaded());
    const dialog = within(screen.getByRole("dialog", { name: "Edit Budget" }));
    expect(dialog.getByLabelText("Category")).toBeDisabled();
    expect(dialog.getByLabelText("Budget amount ($)")).toHaveValue(500);
    fireEvent.change(dialog.getByLabelText("Budget amount ($)"), {
      target: { value: "600" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Save Budget" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[1][0]).toBe("/api/financial/budgets/budget-1");
    expect(fetchMock.mock.calls[1][1].method).toBe("PATCH");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).budgetedAmount).toBe(
      600,
    );
    await loaded();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "$350.00 spent of $600.00",
    );
  });
  it("waits for persistent deletion before removing the budget", async () => {
    const pending = deferred<Response>();
    fetchMock
      .mockResolvedValueOnce(list())
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(list([]));
    render(<BudgetManagement />);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: "Delete Groceries" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm deletion" }));
    expect(
      screen.getByRole("button", { name: "Edit Groceries" }),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][1].method).toBe("DELETE");
    await act(async () => pending.resolve(response({ success: true })));
    expect(
      await screen.findByRole("button", { name: "Create Your First Budget" }),
    ).toBeInTheDocument();
  });
  it("preserves the entered amount and reports a failed write", async () => {
    fetchMock
      .mockResolvedValueOnce(list())
      .mockResolvedValueOnce(
        response({ success: false, error: "Budget quota reached" }, false),
      );
    render(<BudgetManagement />);
    const dialog = within(await openCreate());
    fireEvent.change(dialog.getByLabelText("Budget amount ($)"), {
      target: { value: "300" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Save Budget" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Budget quota reached",
    );
    expect(dialog.getByLabelText("Budget amount ($)")).toHaveValue(300);
    expect(mockSuccess).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("says the account is the reason when the server refuses", async () => {
    fetchMock.mockResolvedValueOnce(list()).mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({ success: false, error: "Forbidden" }),
    });
    render(<BudgetManagement />);
    const dialog = within(await openCreate());
    const amount = dialog.getByLabelText("Budget amount ($)");
    fireEvent.change(amount, { target: { value: "300" } });
    fireEvent.submit(amount.closest("form")!);
    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Your account does not include this budget feature.",
    );
  });
  it("rejects fractional cents before making a request", async () => {
    render(<BudgetManagement />);
    const dialog = within(await openCreate());
    const amount = dialog.getByLabelText("Budget amount ($)");
    fireEvent.change(amount, { target: { value: "1.001" } });
    fireEvent.submit(amount.closest("form")!);
    expect(await dialog.findByRole("alert")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("prevents duplicate writes while a save is pending", async () => {
    const pending = deferred<Response>();
    fetchMock
      .mockResolvedValueOnce(list())
      .mockReturnValueOnce(pending.promise);
    render(<BudgetManagement />);
    const dialog = within(await openCreate());
    const amount = dialog.getByLabelText("Budget amount ($)");
    fireEvent.change(amount, { target: { value: "300" } });
    fireEvent.submit(amount.closest("form")!);
    fireEvent.submit(amount.closest("form")!);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(async () => pending.resolve(response({ success: true })));
  });
  it("aborts an old owner's read and ignores a late response", async () => {
    const pending = deferred<Response>();
    fetchMock
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(list([]));
    const { rerender } = render(<BudgetManagement />);
    const oldSignal = fetchMock.mock.calls[0][1].signal as AbortSignal;
    mockAuth = { user: { id: "owner-2" }, loading: false };
    rerender(<BudgetManagement />);
    expect(oldSignal.aborted).toBe(true);
    await screen.findByRole("button", { name: "Create Your First Budget" });
    await act(async () => pending.resolve(list()));
    expect(
      screen.queryByRole("button", { name: "Edit Groceries" }),
    ).not.toBeInTheDocument();
  });
  it("clears the old owner's visible amounts as soon as the account changes", async () => {
    fetchMock
      .mockResolvedValueOnce(list())
      .mockReturnValueOnce(new Promise(() => {}));
    const { rerender } = render(<BudgetManagement />);
    await loaded();
    mockAuth = { user: { id: "owner-2" }, loading: false };
    rerender(<BudgetManagement />);
    expect(
      screen.queryByRole("button", { name: "Edit Groceries" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Loading budgets" }),
    ).toBeInTheDocument();
  });
  it("ignores an old owner's late write completion without refreshing the new account", async () => {
    const pending = deferred<Response>();
    fetchMock
      .mockResolvedValueOnce(list())
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(list([]));
    const { rerender } = render(<BudgetManagement />);
    const dialog = within(await openCreate());
    fireEvent.change(dialog.getByLabelText("Budget amount ($)"), {
      target: { value: "300" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Save Budget" }));
    const oldSignal = fetchMock.mock.calls[1][1].signal as AbortSignal;
    mockAuth = { user: { id: "owner-2" }, loading: false };
    rerender(<BudgetManagement />);
    expect(oldSignal.aborted).toBe(true);
    await screen.findByRole("button", { name: "Create Your First Budget" });
    await act(async () => pending.resolve(response({ success: true })));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(mockSuccess).not.toHaveBeenCalled();
    expect(mockError).not.toHaveBeenCalled();
  });
});
