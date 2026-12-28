/**
 * Credit Repair GoodwillScreen — real-data wiring (PARITY-P2).
 *
 * The screen used to render a hardcoded LETTERS array behind a fake setTimeout
 * load. It now fetches the user's real goodwill letters from
 * creditRepairApi.getGoodwillLetters (GET /api/credit-repair/goodwill) with honest
 * inline loading/error/empty states and pull-to-refresh. These tests prove the
 * real letters render, the former hardcoded creditors/dates never appear, each
 * honest state shows, and a letter is written only from what the person enters.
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
import { router } from "expo-router";
import type { GoodwillLetter } from "../../services/api/creditRepair";

const mockGetGoodwillLetters = jest.fn();
const mockCreateGoodwillLetter = jest.fn();

// RN's RefreshControl resolves undefined under this jest setup; stub just that
// module so the ScrollView's refreshControl prop renders.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);

jest.mock("../../services/api/creditRepair", () => ({
  creditRepairApi: {
    getGoodwillLetters: (...args: unknown[]) =>
      mockGetGoodwillLetters(...args),
    createGoodwillLetter: (...args: unknown[]) =>
      mockCreateGoodwillLetter(...args),
  },
}));

// expo-router is mocked globally in jest.setup.js.

import GoodwillScreen from "../../../app/credit-repair/goodwill";

function letter(over: Partial<GoodwillLetter> = {}): GoodwillLetter {
  return {
    id: "g1",
    creditor: "Wells Fargo Bank",
    status: "sent",
    createdAt: "2026-01-10T00:00:00.000Z",
    ...over,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("Credit Repair GoodwillScreen", () => {
  it("fetches goodwill letters from the API on mount", async () => {
    mockGetGoodwillLetters.mockResolvedValue({
      success: true,
      data: { letters: [] },
    });
    render(<GoodwillScreen />);
    await waitFor(() =>
      expect(mockGetGoodwillLetters).toHaveBeenCalledTimes(1),
    );
  });

  it("renders real letters with their own status; never the removed mock values", async () => {
    mockGetGoodwillLetters.mockResolvedValue({
      success: true,
      data: {
        letters: [
          letter({ id: "g1", creditor: "Wells Fargo Bank", status: "approved" }),
          letter({ id: "g2", creditor: "American Express", status: "sent" }),
          letter({ id: "g3", creditor: "Citibank", status: "sent" }),
          letter({ id: "g4", creditor: "US Bank", status: "denied" }),
          letter({ id: "g5", creditor: "TD Bank", status: "draft" }),
        ],
      },
    });

    render(<GoodwillScreen />);

    // Real letter fields.
    expect(await screen.findByText("Wells Fargo Bank")).toBeTruthy();
    expect(screen.getByText("American Express")).toBeTruthy();
    expect(screen.getByText("Citibank")).toBeTruthy();
    expect(screen.getByText("US Bank")).toBeTruthy();
    expect(screen.getByText("TD Bank")).toBeTruthy();
    expect(screen.getByLabelText("Status: Approved")).toBeTruthy();
    expect(screen.getAllByLabelText("Status: Sent")).toHaveLength(2);
    // A refusal says so; it is not folded into "answered".
    expect(screen.getByLabelText("Status: Refused")).toBeTruthy();
    expect(screen.getByLabelText("Status: Draft, not sent")).toBeTruthy();

    // Former hardcoded LETTERS creditors + dates must never appear.
    expect(screen.queryByText("Chase Bank")).toBeNull();
    expect(screen.queryByText("Capital One")).toBeNull();
    expect(screen.queryByText("Discover")).toBeNull();
    expect(screen.queryByText("Bank of America")).toBeNull();
    expect(screen.queryByText("2024-11-15")).toBeNull();
    expect(screen.queryByText("2024-12-05")).toBeNull();
  });

  it("shows the loading state while the first fetch is in flight", () => {
    mockGetGoodwillLetters.mockReturnValue(
      new Promise<never>(() => undefined),
    );
    render(<GoodwillScreen />);
    expect(
      screen.getByTestId("credit-repair-goodwill-loading"),
    ).toBeTruthy();
  });

  it("shows an honest error state with retry when the fetch fails", async () => {
    mockGetGoodwillLetters.mockResolvedValue({
      success: false,
      error: { code: "NETWORK_ERROR", message: "Network down" },
    });

    render(<GoodwillScreen />);

    expect(
      await screen.findByTestId("credit-repair-goodwill-error"),
    ).toBeTruthy();
    expect(screen.getByText("Network down")).toBeTruthy();

    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() =>
      expect(mockGetGoodwillLetters).toHaveBeenCalledTimes(2),
    );
  });

  it("shows the inline empty state when there are no letters", async () => {
    mockGetGoodwillLetters.mockResolvedValue({
      success: true,
      data: { letters: [] },
    });
    render(<GoodwillScreen />);
    expect(
      await screen.findByTestId("credit-repair-goodwill-empty"),
    ).toBeTruthy();
    expect(screen.getByText("No goodwill letters yet")).toBeTruthy();
  });

  it("re-fetches on pull-to-refresh", async () => {
    mockGetGoodwillLetters.mockResolvedValue({
      success: true,
      data: { letters: [letter()] },
    });

    const { UNSAFE_getByType } = render(<GoodwillScreen />);
    await screen.findByText("Wells Fargo Bank");

    const scroll = UNSAFE_getByType(ScrollView);
    await act(async () => {
      await scroll.props.refreshControl.props.onRefresh();
    });

    // mount + refresh
    expect(mockGetGoodwillLetters).toHaveBeenCalledTimes(2);
  });

  describe("writing a letter", () => {
    const write = () => screen.getByText("Write my letter");

    async function fillForm(date = "2026-03-15") {
      mockGetGoodwillLetters.mockResolvedValue({
        success: true,
        data: { letters: [] },
      });
      render(<GoodwillScreen />);
      await screen.findByText("No goodwill letters yet");
      fireEvent.changeText(screen.getByLabelText("Creditor"), " Citibank ");
      fireEvent.changeText(
        screen.getByLabelText("Last four digits of the account"),
        "1234",
      );
      fireEvent.changeText(
        screen.getByLabelText("Date of the late payment"),
        date,
      );
      fireEvent.press(screen.getByLabelText("Medical Emergency"));
    }

    it("sends only what was entered, then shows the letter and that it was not sent", async () => {
      mockCreateGoodwillLetter.mockResolvedValue({
        success: true,
        data: letter({ creditor: "Citibank", letterContent: "Dear Citibank" }),
      });
      await fillForm();
      fireEvent.changeText(
        screen.getByLabelText("What happened (optional)"),
        "I was in hospital",
      );
      fireEvent.press(screen.getByLabelText("3 to 5 years"));
      fireEvent.press(screen.getByLabelText("None"));
      fireEvent.press(write());

      expect(await screen.findByText("Dear Citibank")).toBeTruthy();
      expect(mockCreateGoodwillLetter).toHaveBeenCalledWith({
        creditorName: "Citibank",
        accountNumber: "1234",
        latePaymentDate: "2026-03-15",
        reason: "Medical Emergency",
        customerFor: "3-5",
        otherLatePayments: "none",
        circumstances: "I was in hospital",
      });
      expect(screen.getByText(/We have not sent it/)).toBeTruthy();

      fireEvent.press(screen.getByText("Close letter"));
      expect(screen.queryByText("Dear Citibank")).toBeNull();
    });

    it("does not ask for a letter until the date is a real day", async () => {
      await fillForm("2026-02-31");
      fireEvent.press(write());
      expect(mockCreateGoodwillLetter).not.toHaveBeenCalled();
    });

    it("sends the person to the profile when that is what is missing", async () => {
      mockCreateGoodwillLetter.mockResolvedValue({
        success: false,
        error: {
          code: "HTTP_422",
          message: "x",
          details: { reason: "profile_incomplete", error: "Add your address." },
        },
      });
      await fillForm();
      fireEvent.press(write());
      expect(await screen.findByText("Add your address.")).toBeTruthy();
      fireEvent.press(screen.getByText("Open your profile"));
      expect(router.push).toHaveBeenCalledWith("/settings/profile");
    });

    it("opens a letter written before", async () => {
      mockGetGoodwillLetters.mockResolvedValue({
        success: true,
        data: { letters: [letter({ letterContent: "Dear Wells" })] },
      });
      render(<GoodwillScreen />);
      fireEvent.press(await screen.findByText("Read letter"));
      expect(screen.getByText("Dear Wells")).toBeTruthy();
    });
  });
});
