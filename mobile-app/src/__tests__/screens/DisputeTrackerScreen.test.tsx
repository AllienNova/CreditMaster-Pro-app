import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import DisputesTab from "../../../app/(tabs)/disputes";
import StudentLoansTab from "../../../app/(tabs)/student-loans";
import StudentLoansScreen from "../../../app/student-loans/index";
import { DisputeTrackerScreen } from "../../components/credit-repair/DisputeTrackerScreen";
import { useDisputeStore } from "../../store/disputeStore";
import type { Dispute } from "../../services/api/types";

jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

const fetchDisputes = jest.fn().mockResolvedValue(undefined);
const show = (state: {
  disputes?: Dispute[];
  isLoading?: boolean;
  error?: string | null;
}) => {
  useDisputeStore.setState({
    disputes: [],
    isLoading: false,
    error: null,
    fetchDisputes,
    ...state,
  });
  render(<DisputeTrackerScreen />);
};

const dispute = (over: Partial<Dispute>): Dispute =>
  ({
    id: "d1",
    creditorName: "Bank A",
    bureau: "equifax",
    itemType: "late_payment",
    status: "draft",
    createdAt: "2026-03-02",
    ...over,
  }) as Dispute;

beforeEach(() => jest.clearAllMocks());

it("loads on focus and separates loading, failure and empty", () => {
  show({ isLoading: true });
  expect(fetchDisputes).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId("disputes-loading")).toBeTruthy();
  expect(screen.queryByTestId("disputes-empty")).toBeNull();
});

it("shows a failure and retries", () => {
  show({ error: "We could not load your disputes." });
  expect(screen.getByTestId("disputes-error")).toBeTruthy();
  expect(screen.queryByTestId("disputes-empty")).toBeNull();
  fireEvent.press(screen.getByText("Try again"));
  expect(fetchDisputes).toHaveBeenCalledTimes(2);
});

it("offers a first dispute when there are none", () => {
  show({});
  expect(screen.getByTestId("disputes-empty")).toBeTruthy();
  fireEvent.press(screen.getByText("Start a dispute"));
  expect(router.push).toHaveBeenCalledWith("/dispute/create");
});

it("lists each dispute with its own status and claims no points", () => {
  show({
    disputes: [
      dispute({}),
      dispute({ id: "d2", creditorName: "Bank B", status: "resolved" }),
    ],
  });
  expect(screen.queryByText(/pts|points/i)).toBeNull();
  fireEvent.press(
    screen.getByLabelText(
      "Bank A. Equifax. Created Mar 2, 2026. Draft, not mailed",
    ),
  );
  expect(router.push).toHaveBeenCalledWith("/dispute/d1");
  fireEvent.press(screen.getByText("Closed"));
  expect(screen.queryByText("Bank A")).toBeNull();
  expect(screen.getByText("Bank B")).toBeTruthy();
  fireEvent.press(screen.getByText("Open"));
  expect(screen.getByText("No disputes match this.")).toBeTruthy();
});

it("says what a sparse record lacks", () => {
  show({
    disputes: [
      dispute({
        creditorName: undefined,
        bureau: undefined,
        createdAt: undefined,
      }),
    ],
  });
  expect(
    screen.getByLabelText(
      "Late payment. Bureau not recorded. Draft, not mailed",
    ),
  ).toBeTruthy();
});

it("links the letter tools", () => {
  show({});
  const links = [
    ["Letter templates", "/dispute/templates"],
    ["Dispute strategies", "/dispute/strategies"],
    ["Results so far", "/analytics/disputes"],
  ] as const;
  for (const [title, href] of links) {
    fireEvent.press(screen.getByText(title));
    expect(router.push).toHaveBeenLastCalledWith(href);
  }
});

it("reloads when pulled down", async () => {
  show({});
  const pull = screen.UNSAFE_getByType("RefreshControl" as never);
  await act(async () => pull.props.onRefresh());
  expect(fetchDisputes).toHaveBeenCalledTimes(2);
});

it("serves the tab routes from the real screens", () => {
  expect(DisputesTab).toBe(DisputeTrackerScreen);
  expect(StudentLoansTab).toBe(StudentLoansScreen);
});
