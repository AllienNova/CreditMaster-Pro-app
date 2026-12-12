/**
 * dispute/[id]: marking a dispute as mailed.
 *
 * The detail screen's "Send Dispute" button did nothing at all, and the
 * template screen's Send, the only other way to record one, said a dispute had
 * been submitted to the bureau. Fynvita mails nothing: marking a draft as
 * mailed records that the user mailed it. (DisputeDetailScreen.test.tsx holds
 * the older checks of how the screen reads the store.)
 */
import React from "react";
import { Alert } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import DisputeDetailScreen from "../../../app/dispute/[id]";

let mockState: Record<string, unknown>;
jest.mock("../../store/disputeStore", () => ({ useDisputeStore: () => mockState }));
jest.mock("expo-router", () => ({ useLocalSearchParams: () => ({ id: "dispute-1" }) }));

const DRAFT = {
  id: "dispute-1",
  userId: "user-1",
  bureau: "equifax",
  status: "draft",
  itemType: "time_barred",
  creditorName: "Capital One",
  disputeReason: "A debt older than seven years still on the report",
  letterContent: "THE LETTER",
  createdAt: "2026-10-24T10:00:00.000Z",
};

const mockFetch = jest.fn();
const mockSend = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mockState = {
    currentDispute: DRAFT,
    isLoading: false,
    isSending: false,
    error: null,
    fetchDisputeById: mockFetch,
    sendDispute: mockSend,
  };
});

it("shows the dispute it was opened for", () => {
  render(<DisputeDetailScreen />);

  expect(mockFetch).toHaveBeenCalledWith("dispute-1");
  expect(screen.getByText("Capital One")).toBeTruthy();
  expect(screen.getByText("A debt older than seven years still on the report")).toBeTruthy();
});

// The server records when a dispute was created, mailed and resolved, and no
// time of a last update: the screen once showed the creation time as one.
it("shows the times the server records, and no last update", () => {
  render(<DisputeDetailScreen />);

  expect(screen.getByText("Dispute Created")).toBeTruthy();
  expect(screen.queryByText("Last Updated")).toBeNull();
});

it("does not show the dispute opened before when this one did not load", () => {
  mockState.currentDispute = { ...DRAFT, id: "dispute-0", creditorName: "Old Creditor" };
  mockState.error = "Failed to fetch dispute";
  render(<DisputeDetailScreen />);

  expect(screen.queryByText("Old Creditor")).toBeNull();
  expect(screen.getByText("Failed to fetch dispute")).toBeTruthy();
});

it("asks before marking a draft as mailed, and says Fynvita mails nothing", () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  render(<DisputeDetailScreen />);

  fireEvent.press(screen.getByText("Mark as Mailed"));

  expect(alert).toHaveBeenCalledWith(
    "Mark as mailed?",
    "Do this once you have mailed the letter to Equifax. Fynvita does not mail letters.",
    expect.any(Array),
  );
  expect(mockSend).not.toHaveBeenCalled();
});

async function confirmMailed(): Promise<jest.SpyInstance> {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  render(<DisputeDetailScreen />);
  fireEvent.press(screen.getByText("Mark as Mailed"));
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => Promise<void> }[];
  await buttons.find((b) => b.text === "Mark as Mailed")?.onPress?.();
  return alert;
}

it("marks it as mailed once confirmed", async () => {
  mockSend.mockResolvedValue(true);
  const alert = await confirmMailed();

  expect(mockSend).toHaveBeenCalledWith("dispute-1");
  expect(alert).toHaveBeenCalledTimes(1);
});

it("says so when it could not be marked, and keeps the draft to try again", async () => {
  mockSend.mockResolvedValue(false);
  const alert = await confirmMailed();

  await waitFor(() =>
    expect(alert).toHaveBeenCalledWith(
      "Not marked as mailed",
      "We couldn't update the dispute. Check your connection and try again.",
    ),
  );
  expect(mockSend).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Capital One")).toBeTruthy();
  expect(screen.queryByText("Marked as Mailed")).toBeNull();
  expect(screen.getByText("Mark as Mailed")).toBeTruthy();
  // The store records the failure; the dispute stays on screen.
  mockState.error = "Failed to send dispute";
  screen.rerender(<DisputeDetailScreen />);
  expect(screen.getByText("Capital One")).toBeTruthy();
});

it("marks nothing when the user cancels", () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  render(<DisputeDetailScreen />);

  fireEvent.press(screen.getByText("Mark as Mailed"));
  const buttons = alert.mock.calls[0][2] as { text: string; style?: string; onPress?: () => void }[];
  buttons.filter((b) => b.style === "cancel").forEach((b) => b.onPress?.());

  expect(buttons.some((b) => b.style === "cancel")).toBe(true);
  expect(mockSend).not.toHaveBeenCalled();
});

it("waits while marking, so it cannot be marked twice", () => {
  mockState.isSending = true;
  render(<DisputeDetailScreen />);

  expect(screen.getByRole("button", { name: "Mark as Mailed" }).props.accessibilityState).toEqual(
    expect.objectContaining({ disabled: true, busy: true }),
  );
});

it("offers marking only for a draft, and shows a marked dispute as the user's own record", () => {
  mockState.currentDispute = { ...DRAFT, status: "sent", sentAt: "2026-10-25T09:00:00.000Z" };
  render(<DisputeDetailScreen />);

  expect(screen.queryByText("Mark as Mailed")).toBeNull();
  expect(screen.getByText("Marked as Mailed")).toBeTruthy();
  expect(screen.getByText("You marked the letter to Equifax as mailed")).toBeTruthy();
  expect(screen.queryByText(/sent to bureau/)).toBeNull();
});
