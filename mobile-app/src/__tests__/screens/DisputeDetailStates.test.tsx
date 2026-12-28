/** The dispute screen shows only the dispute it asked for, as recorded. */
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import DisputeDetailScreen from "../../../app/dispute/[id]";
import { useDisputeStore } from "../../store/disputeStore";
import type { Dispute } from "../../services/api/types";

let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));

const fetchDisputeById = jest.fn().mockResolvedValue(undefined);
const show = (
  currentDispute: Partial<Dispute> | null,
  error: string | null = null,
) => {
  useDisputeStore.setState({
    currentDispute: currentDispute as Dispute | null,
    isLoading: false,
    error,
    fetchDisputeById,
  });
  render(<DisputeDetailScreen />);
};

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { id: "d1" };
});

it("never shows the dispute opened before, and retries", () => {
  show(
    { id: "other", creditorName: "Bank Z" },
    "We could not load that dispute.",
  );
  expect(screen.queryByText("Bank Z")).toBeNull();
  fireEvent.press(screen.getByText("Try again"));
  expect(fetchDisputeById).toHaveBeenLastCalledWith("d1");
  expect(fetchDisputeById).toHaveBeenCalledTimes(2);
});

it("asks for nothing without an id", () => {
  mockParams = {};
  show(null);
  expect(fetchDisputeById).not.toHaveBeenCalled();
  expect(screen.getByText("Dispute not found")).toBeTruthy();
  expect(screen.queryByText("Try again")).toBeNull();
});

it("shows the outcome, the bureau's answer and the letter", () => {
  show({
    id: "d1",
    creditorName: "Bank A",
    bureau: "equifax",
    itemType: "late_payment",
    status: "resolved",
    outcome: "verified",
    disputeReason: "Not late",
    responseDetails: "Checked with the lender",
    letterContent: "Dear Equifax",
    createdAt: "2026-03-01",
    sentAt: "2026-03-02",
    resolvedAt: "2026-03-20",
  });
  expect(screen.getByLabelText("Type: Late payment")).toBeTruthy();
  expect(screen.getByText("The bureau says it is accurate")).toBeTruthy();
  expect(screen.getByText("Checked with the lender")).toBeTruthy();
  expect(screen.queryByText("Mark as Mailed")).toBeNull();
  fireEvent.press(screen.getByText("View letter"));
  expect(screen.getByText("Dear Equifax")).toBeTruthy();
  fireEvent.press(screen.getByText("Hide letter"));
  expect(screen.queryByText("Dear Equifax")).toBeNull();
});

it("says what a sparse record lacks", () => {
  show({
    id: "d1",
    itemType: "",
    status: "odd" as Dispute["status"],
    createdAt: "2026-03-01",
    resolvedAt: "2026-03-20",
  });
  expect(screen.getByLabelText("Status: Not known")).toBeTruthy();
  expect(screen.getByLabelText("Bureau: Not recorded")).toBeTruthy();
  expect(screen.getByText("No reason was recorded.")).toBeTruthy();
  expect(screen.getByText("No outcome was recorded")).toBeTruthy();
  expect(screen.queryByLabelText(/^Type/)).toBeNull();
});
