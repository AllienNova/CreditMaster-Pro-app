/**
 * AccountDetailsModal Component Tests
 *
 * Tests for the account details modal with transactions and sync functionality.
 */

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AccountDetailsModal from "../AccountDetailsModal";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: "user-1", email: "test@test.com" },
  }),
}));

jest.mock("@/lib/financial/plaid-service", () => ({}));

const mockAccount = {
  id: "acc-1",
  itemId: "item-1",
  userId: "user-1",
  accountId: "plaid-acc-1",
  institutionId: "ins-1",
  institutionName: "Chase",
  accountName: "Checking Account",
  accountType: "depository" as const,
  accountSubtype: "checking",
  mask: "1234",
  currentBalance: 5000,
  availableBalance: 4500,
  currency: "USD",
  lastSynced: new Date("2026-02-20T10:00:00Z"),
  createdAt: new Date("2025-01-01T10:00:00Z"),
};

const mockTransactions = [
  {
    id: "t-1",
    accountId: "plaid-acc-1",
    userId: "user-1",
    transactionId: "txn-1",
    date: new Date("2026-02-20"),
    amount: 25.5,
    name: "Coffee Shop",
    merchantName: "Starbucks",
    category: ["Food and Drink"],
    pending: false,
    paymentChannel: "in store",
  },
  {
    id: "t-2",
    accountId: "plaid-acc-1",
    userId: "user-1",
    transactionId: "txn-2",
    date: new Date("2026-02-18"),
    amount: -3000,
    name: "Payroll",
    merchantName: "ACME Corp",
    category: ["Transfer", "Payroll"],
    pending: false,
    paymentChannel: "other",
  },
];

describe("AccountDetailsModal", () => {
  const mockOnClose = jest.fn();
  const mockOnRefresh = jest.fn();

  beforeEach(() => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            data: mockTransactions,
          }),
      }),
    ) as jest.Mock;
  });

  it("renders without crashing", () => {
    render(
      <AccountDetailsModal
        account={mockAccount}
        onClose={mockOnClose}
        onRefresh={mockOnRefresh}
      />,
    );
    expect(screen.getAllByText("Chase").length).toBeGreaterThanOrEqual(1);
  });

  it("displays account name and mask", () => {
    render(
      <AccountDetailsModal
        account={mockAccount}
        onClose={mockOnClose}
        onRefresh={mockOnRefresh}
      />,
    );
    expect(screen.getByText("Checking Account")).toBeInTheDocument();
    expect(screen.getAllByText(/1234/).length).toBeGreaterThanOrEqual(1);
  });

  it("displays current balance", () => {
    render(
      <AccountDetailsModal
        account={mockAccount}
        onClose={mockOnClose}
        onRefresh={mockOnRefresh}
      />,
    );
    expect(screen.getByText(/5,000/)).toBeInTheDocument();
  });

  it("displays transactions after loading", async () => {
    render(
      <AccountDetailsModal
        account={mockAccount}
        onClose={mockOnClose}
        onRefresh={mockOnRefresh}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Coffee Shop")).toBeInTheDocument();
      expect(screen.getByText("Payroll")).toBeInTheDocument();
    });
  });

  it("shows No transactions found when empty", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            data: [],
          }),
      }),
    ) as jest.Mock;

    render(
      <AccountDetailsModal
        account={mockAccount}
        onClose={mockOnClose}
        onRefresh={mockOnRefresh}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("No transactions found")).toBeInTheDocument();
    });
  });

  it("calls onClose when close button is clicked", () => {
    render(
      <AccountDetailsModal
        account={mockAccount}
        onClose={mockOnClose}
        onRefresh={mockOnRefresh}
      />,
    );

    const closeButton = screen.getByRole("button", { name: /close/i });
    fireEvent.click(closeButton);
    expect(mockOnClose).toHaveBeenCalled();
  });

  it("has a Sync Transactions button", () => {
    render(
      <AccountDetailsModal
        account={mockAccount}
        onClose={mockOnClose}
        onRefresh={mockOnRefresh}
      />,
    );
    expect(screen.getByText("Sync Transactions")).toBeInTheDocument();
  });

  it("displays account type information", () => {
    render(
      <AccountDetailsModal
        account={mockAccount}
        onClose={mockOnClose}
        onRefresh={mockOnRefresh}
      />,
    );
    expect(screen.getAllByText(/depository/i).length).toBeGreaterThanOrEqual(1);
  });

  const renderModal = () =>
    render(
      <AccountDetailsModal
        account={mockAccount}
        onClose={mockOnClose}
        onRefresh={mockOnRefresh}
      />,
    );

  it("reports a failed load as a failure, then retries", async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      json: async () => ({}),
    })) as unknown as typeof fetch;
    renderModal();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load the transactions for this account.",
    );
    expect(screen.queryByText("No transactions found")).not.toBeInTheDocument();

    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        data: [{ ...mockTransactions[0], date: "2026-02-20T00:00:00.000Z" }],
      }),
    })) as unknown as typeof fetch;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Coffee Shop")).toBeInTheDocument();
    expect(
      screen.getByText(
        new RegExp(`${new Date(2026, 1, 20).toLocaleDateString()} •`),
      ),
    ).toBeInTheDocument();
  });

  it("says so when the account could not be refreshed", async () => {
    renderModal();
    await screen.findByText("Coffee Shop");
    // The refresh is refused; reading the stored rows still works.
    global.fetch = jest.fn(async (_url: string, init?: RequestInit) => ({
      ok: init?.method !== "POST",
      json: async () => ({ data: mockTransactions }),
    })) as unknown as typeof fetch;
    fireEvent.click(screen.getByRole("button", { name: "Sync Transactions" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not refresh this account.",
    );
  });

  it("is a named dialog with no control that does nothing", async () => {
    renderModal();
    expect(screen.getByRole("dialog")).toHaveAccessibleName();
    expect(
      await screen.findByRole("region", { name: "Recent transactions" }),
    ).toHaveAttribute("tabindex", "0");
    expect(
      screen.queryByRole("button", { name: /disconnect|view reports/i }),
    ).not.toBeInTheDocument();
  });
});
