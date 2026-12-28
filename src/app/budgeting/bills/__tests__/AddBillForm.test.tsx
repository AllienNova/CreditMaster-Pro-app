import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

const mockGetSession = jest.fn();
jest.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { getSession: () => mockGetSession() } }),
}));

import { AddBillForm } from "../AddBillForm";

const mockFetch = jest.fn();
const onAdded = jest.fn();
const onCancel = jest.fn();

function fillAndSave() {
  render(<AddBillForm onAdded={onAdded} onCancel={onCancel} />);
  fireEvent.change(screen.getByLabelText("Biller"), {
    target: { value: " Acme Power " },
  });
  fireEvent.change(screen.getByLabelText("Amount"), {
    target: { value: "42.50" },
  });
  fireEvent.change(screen.getByLabelText("Next due date"), {
    target: { value: "2027-01-15" },
  });
  fireEvent.change(screen.getByLabelText("How often"), {
    target: { value: "yearly" },
  });
  fireEvent.click(screen.getByLabelText("I pay this by autopay"));
  fireEvent.click(screen.getByRole("button", { name: "Save bill" }));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
  mockGetSession.mockResolvedValue({
    data: { session: { access_token: "test-token" } },
  });
});

describe("AddBillForm", () => {
  it("saves what was entered", async () => {
    mockFetch.mockResolvedValue({ ok: true });
    fillAndSave();
    await waitFor(() => expect(onAdded).toHaveBeenCalled());

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/financial/bills");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer test-token");
    expect(JSON.parse(init.body)).toEqual({
      merchantName: "Acme Power",
      amount: 42.5,
      nextDueDate: "2027-01-15",
      category: "utilities",
      frequency: "yearly",
      isAutoPay: true,
    });
  });

  it("asks for missing details and sends nothing", () => {
    render(<AddBillForm onAdded={onAdded} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: "Save bill" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a name, an amount above zero and a due date.",
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("does not claim a bill was added when the save fails", async () => {
    mockFetch.mockResolvedValue({ ok: false });
    fillAndSave();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not save this bill. Nothing was added.",
    );
    expect(onAdded).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save bill" })).toBeEnabled();
  });

  it("asks a signed-out person to sign in", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    fillAndSave();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sign in to add a bill.",
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("cancels", () => {
    render(<AddBillForm onAdded={onAdded} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
  });
});
