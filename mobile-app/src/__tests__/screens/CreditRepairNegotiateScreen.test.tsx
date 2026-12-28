/**
 * Credit Repair NegotiateScreen — real-data wiring (PARITY-P2).
 *
 * The screen used to render a hardcoded DEBTS array behind a fake setTimeout
 * load. It now fetches the user's real pay-for-delete negotiations from
 * creditRepairApi.getNegotiations (GET /api/credit-repair/negotiate) with honest
 * inline loading/error/empty states and pull-to-refresh. These tests prove the
 * real negotiations render, the former hardcoded creditors/dates never appear,
 * the summary is computed from real data, and each honest state shows.
 */

import React from "react";
import { ScrollView } from "react-native";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react-native";
import type { NegotiationDebt } from "../../services/api/creditRepair";

const mockGetNegotiations = jest.fn();
const mockCreateNegotiation = jest.fn();

// RN's RefreshControl resolves undefined under this jest setup; stub just that
// module so the ScrollView's refreshControl prop renders.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);

jest.mock("../../services/api/creditRepair", () => ({
  creditRepairApi: {
    createNegotiation: (...args: unknown[]) => mockCreateNegotiation(...args),
    getNegotiations: (...args: unknown[]) => mockGetNegotiations(...args),
  },
}));

// expo-router is mocked globally in jest.setup.js.

import NegotiateScreen from "../../../app/credit-repair/negotiate";

function debt(over: Partial<NegotiationDebt> = {}): NegotiationDebt {
  return {
    id: "n1",
    creditor: "Midland Credit",
    balance: 2000,
    originalBalance: 3000,
    status: "failed",
    updatedAt: "2026-01-10T00:00:00.000Z",
    ...over,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("Credit Repair NegotiateScreen", () => {
  it("fetches negotiations from the API on mount", async () => {
    mockGetNegotiations.mockResolvedValue({
      success: true,
      data: { debts: [] },
    });
    render(<NegotiateScreen />);
    await waitFor(() =>
      expect(mockGetNegotiations).toHaveBeenCalledTimes(1),
    );
  });

  it("renders real negotiations with their own status; never the removed mock values", async () => {
    mockGetNegotiations.mockResolvedValue({
      success: true,
      data: {
        debts: [
          debt({
            id: "n1",
            creditor: "Midland Credit",
            balance: 2000,
            originalBalance: 3000,
            status: "failed",
          }),
          debt({
            id: "n2",
            creditor: "Portfolio Recovery",
            balance: 800,
            originalBalance: 800,
            status: "negotiating",
          }),
          debt({
            id: "n3",
            creditor: "LVNV Funding",
            balance: 0,
            originalBalance: 4000,
            status: "completed",
          }),
        ],
      },
    });

    render(<NegotiateScreen />);

    // Real creditor names.
    expect(await screen.findByText("Midland Credit")).toBeTruthy();
    expect(screen.getByText("Portfolio Recovery")).toBeTruthy();
    expect(screen.getByText("LVNV Funding")).toBeTruthy();

    // A failed negotiation says so; it is not shown as still active.
    expect(screen.getByLabelText("Status: No agreement")).toBeTruthy();
    expect(screen.getByLabelText("Status: Negotiating")).toBeTruthy();
    expect(screen.getByLabelText("Status: Completed")).toBeTruthy();

    expect(screen.getByLabelText("Balance: $2,000")).toBeTruthy();
    expect(screen.getByLabelText("Original balance: $3,000")).toBeTruthy();

    // A falling balance is not money saved, so no total is claimed.
    expect(screen.queryByText(/saved/i)).toBeNull();
    expect(screen.queryByText("$5,000")).toBeNull();

    // Former hardcoded DEBTS creditors + dates must never appear.
    expect(screen.queryByText("Collection Agency A")).toBeNull();
    expect(screen.queryByText("Medical Collections")).toBeNull();
    expect(screen.queryByText("Credit Card Debt")).toBeNull();
    expect(screen.queryByText("Utility Company")).toBeNull();
    expect(screen.queryByText("Last contact: 2024-12-01")).toBeNull();
    expect(screen.queryByText("Last contact: 2024-11-15")).toBeNull();
  });

  it("shows the loading state while the first fetch is in flight", () => {
    mockGetNegotiations.mockReturnValue(new Promise<never>(() => undefined));
    render(<NegotiateScreen />);
    expect(
      screen.getByTestId("credit-repair-negotiate-loading"),
    ).toBeTruthy();
  });

  it("shows an honest error state with retry when the fetch fails", async () => {
    mockGetNegotiations.mockResolvedValue({
      success: false,
      error: { code: "NETWORK_ERROR", message: "Network down" },
    });

    render(<NegotiateScreen />);

    expect(
      await screen.findByTestId("credit-repair-negotiate-error"),
    ).toBeTruthy();
    expect(screen.getByText("Network down")).toBeTruthy();

    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() =>
      expect(mockGetNegotiations).toHaveBeenCalledTimes(2),
    );
  });

  it("shows the inline empty state when there are no negotiations", async () => {
    mockGetNegotiations.mockResolvedValue({
      success: true,
      data: { debts: [] },
    });
    render(<NegotiateScreen />);
    expect(
      await screen.findByTestId("credit-repair-negotiate-empty"),
    ).toBeTruthy();
    expect(screen.getByText("No debts in negotiation yet")).toBeTruthy();
  });

  it("re-fetches on pull-to-refresh", async () => {
    mockGetNegotiations.mockResolvedValue({
      success: true,
      data: { debts: [debt()] },
    });

    const { UNSAFE_getByType } = render(<NegotiateScreen />);
    await screen.findByText("Midland Credit");

    const scroll = UNSAFE_getByType(ScrollView);
    await act(async () => {
      await scroll.props.refreshControl.props.onRefresh();
    });

    // mount + refresh
    expect(mockGetNegotiations).toHaveBeenCalledTimes(2);
  });

  it("does not show a missing balance as $0", async () => {
    mockGetNegotiations.mockResolvedValue({
      success: true,
      data: {
        debts: [
          debt({
            creditor: "",
            balance: null,
            originalBalance: null,
            updatedAt: "",
          }),
        ],
      },
    });
    render(<NegotiateScreen />);
    expect(await screen.findByText("Collector not named")).toBeTruthy();
    expect(screen.getByLabelText("Balance: Not recorded")).toBeTruthy();
    expect(screen.queryByText("$0")).toBeNull();
  });

  describe("writing scripts", () => {
    async function fillForm(offer: string) {
      mockGetNegotiations.mockResolvedValue({
        success: true,
        data: { debts: [] },
      });
      render(<NegotiateScreen />);
      await screen.findByText("No debts in negotiation yet");
      const enter = (label: string, text: string) =>
        fireEvent.changeText(screen.getByLabelText(label), text);
      enter("Collection agency", "Midland Credit");
      enter("Account or reference number", "REF-9");
      enter("Original creditor (optional)", "Citibank");
      enter("Balance they say you owe ($)", "2000");
      enter("Your offer (% of the balance)", offer);
    }

    it("sends what was entered and shows all three scripts, none of them sent", async () => {
      mockCreateNegotiation.mockResolvedValue({
        success: true,
        data: {
          phoneScript: "Call text",
          emailScript: "Email text",
          letterScript: "Letter text",
        },
      });
      await fillForm("40");
      expect(screen.getByText("You would offer about $800.")).toBeTruthy();
      fireEvent.press(screen.getByLabelText(/financial hardship/));
      fireEvent.press(screen.getByText("Write my scripts"));

      expect(await screen.findByText("Call text")).toBeTruthy();
      expect(mockCreateNegotiation).toHaveBeenCalledWith({
        collectionAgency: "Midland Credit",
        collectionId: "REF-9",
        originalCreditor: "Citibank",
        currentBalance: 2000,
        targetSettlement: 40,
        financialHardship: true,
      });
      expect(screen.getByText(/Nothing has been sent/)).toBeTruthy();

      fireEvent.press(screen.getByLabelText("Letter"));
      expect(screen.getByText("Letter text")).toBeTruthy();

      fireEvent.press(screen.getByText("Write another"));
      expect(screen.getByText("Write my scripts")).toBeTruthy();
    });

    it("asks for nothing while the offer is out of range", async () => {
      await fillForm("140");
      fireEvent.press(screen.getByText("Write my scripts"));
      expect(mockCreateNegotiation).not.toHaveBeenCalled();
    });

    it("says so when the scripts could not be written", async () => {
      mockCreateNegotiation.mockResolvedValue({
        success: false,
        error: { code: "HTTP_500", message: "x" },
      });
      await fillForm("40");
      fireEvent.press(screen.getByText("Write my scripts"));
      expect(
        await screen.findByText(/could not write your scripts/i),
      ).toBeTruthy();
    });
  });
});
