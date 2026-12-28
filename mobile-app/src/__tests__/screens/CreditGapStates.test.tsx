/** Failure, empty and sparse-record states of the credit builder screens. */
import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { router } from "expo-router";
import GoalsScreen from "../../../app/credit-builder/goals";
import PaymentsScreen from "../../../app/credit-builder/payments";
import PayForDeleteScreen from "../../../app/credit-builder/pay-for-delete";
import UtilizationScreen from "../../../app/credit-builder/utilization";
import {
  creditBuilderRecommendationsApi,
  rentReportingApi,
  type CreditBuilderAction,
  type MonitoringAlert,
  type RentPayment,
} from "../../services/api/credit";
import { creditRepairApi } from "../../services/api/creditRepair";
import { useCreditStore } from "../../store/creditStore";
import { AlertRow } from "../../components/credit/AlertRow";
import { ScoreGauge } from "../../components/ScoreGauge";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const failed = {
  success: false,
  error: { code: "HTTP_500", message: "Server error" },
} as const;

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe("credit goals", () => {
  const fetchScores = jest.fn().mockResolvedValue(undefined);
  const fetchScoreHistory = jest.fn().mockResolvedValue(undefined);
  const show = async (
    state: Partial<ReturnType<typeof useCreditStore.getState>>,
  ) => {
    useCreditStore.setState({
      scores: [],
      scoreError: null,
      historyError: null,
      isLoadingScores: false,
      scoreHistory: null,
      fetchScores,
      fetchScoreHistory,
      ...state,
    });
    render(<GoalsScreen />);
    await act(async () => undefined);
  };
  const withActions = (recommendations: Partial<CreditBuilderAction>[]) =>
    jest.spyOn(creditBuilderRecommendationsApi, "getAll").mockResolvedValue({
      success: true,
      data: { recommendations },
    } as Awaited<ReturnType<typeof creditBuilderRecommendationsApi.getAll>>);

  it("separates no score from a failed or pending one", async () => {
    withActions([]);
    await show({});
    expect(
      screen.getByText("No score history yet, so there is no trend to show."),
    ).toBeTruthy();
    expect(
      screen.getByText("Nothing is suggested for you right now."),
    ).toBeTruthy();
    fireEvent.press(screen.getByText("Open credit monitoring"));
    expect(router.push).toHaveBeenCalledWith("/monitoring");
    act(() => useCreditStore.setState({ isLoadingScores: true }));
    expect(screen.getByText("Loading your scores...")).toBeTruthy();
    fetchScores.mockClear();
    act(() => useCreditStore.setState({ scoreError: "no" }));
    fireEvent.press(screen.getByText("Try again"));
    expect(fetchScores).toHaveBeenCalledTimes(1);
  });

  it("shows the scores there are, and retries the history", async () => {
    withActions([]);
    await show({
      scores: [{ bureau: "experian", score: 701 }] as ReturnType<
        typeof useCreditStore.getState
      >["scores"],
      historyError: "no",
    });
    expect(screen.getByLabelText("Experian: 701")).toBeTruthy();
    fetchScoreHistory.mockClear();
    fireEvent.press(screen.getByText("Try again"));
    expect(fetchScoreHistory).toHaveBeenCalledWith(6);
  });

  it("opens the tool for each action and retries a failed list", async () => {
    withActions([
      { id: "1", title: "Pay on time", category: "payment" },
      {
        id: "2",
        title: "Other",
        category: "new" as CreditBuilderAction["category"],
      },
    ]);
    await show({});
    fireEvent.press(screen.getByText("Pay on time"));
    expect(router.push).toHaveBeenLastCalledWith("/credit-builder/payments");
    fireEvent.press(screen.getByText("Other"));
    expect(router.push).toHaveBeenLastCalledWith("/credit-builder");
    screen.unmount();
    const getAll = jest
      .spyOn(creditBuilderRecommendationsApi, "getAll")
      .mockResolvedValue(failed);
    await show({});
    getAll.mockClear();
    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() => expect(getAll).toHaveBeenCalledTimes(1));
    await screen.findByText("We could not load what to work on.");
  });
});

describe("rent payments", () => {
  const payment = {
    id: "p1",
    accountId: "missing",
    amount: 100000,
    status: "late",
    dueDate: "2026-01-01",
    paidDate: "2026-01-02",
    reportedToCredit: true,
    bureausReported: ["equifax"],
  };
  const withPayments = (payments: unknown[]) =>
    jest.spyOn(rentReportingApi, "getPayments").mockResolvedValue({
      success: true,
      data: { payments: payments as RentPayment[], accounts: [] },
    } as Awaited<ReturnType<typeof rentReportingApi.getPayments>>);

  it("shows one day late, the bureau, and an unknown status or date as it is", async () => {
    withPayments([
      payment,
      {
        ...payment,
        id: "p2",
        status: "odd",
        dueDate: "",
        paidDate: null,
        bureausReported: [],
      },
    ]);
    render(<PaymentsScreen />);
    await screen.findByText("1 day late");
    expect(screen.getByText("Reported to Equifax")).toBeTruthy();
    expect(screen.getByLabelText("Status: odd")).toBeTruthy();
    expect(screen.getByLabelText("Due date: Not recorded")).toBeTruthy();
    fireEvent.press(screen.getByText("Your credit reports"));
    expect(router.push).toHaveBeenLastCalledWith("/reports");
  });

  it("links bills when nothing is reported", async () => {
    withPayments([]);
    render(<PaymentsScreen />);
    fireEvent.press(await screen.findByText("See your bills"));
    expect(router.push).toHaveBeenCalledWith("/financial/bills");
  });
});

describe("utilization", () => {
  const withCards = (cards: unknown[], incompleteCount = 0) =>
    jest.spyOn(creditRepairApi, "getCards").mockResolvedValue({
      success: true,
      data: { cards, incompleteCount },
    } as Awaited<ReturnType<typeof creditRepairApi.getCards>>);

  it("claims no percentage without a limit, and counts what it left out", async () => {
    withCards([{ id: "1", name: "", balance: 10, limit: 0 }], 2);
    render(<UtilizationScreen />);
    await screen.findByText("Card without a name");
    expect(
      screen.getAllByLabelText("Limit in use: No limit recorded"),
    ).toHaveLength(2);
    expect(screen.getByText(/2 more not shown/)).toBeTruthy();
  });

  it("offers the card check when there are no cards", async () => {
    withCards([]);
    render(<UtilizationScreen />);
    fireEvent.press(await screen.findByText("Check a card's figures yourself"));
    expect(router.push).toHaveBeenCalledWith("/credit-builder/secured-card");
  });
});

it("opens the person's own negotiations from pay for delete", () => {
  render(<PayForDeleteScreen />);
  fireEvent.press(screen.getByText("Your negotiations"));
  expect(router.push).toHaveBeenCalledWith("/credit-repair/negotiate");
});

it("reads an alert's status first and leaves out what it lacks", () => {
  const alert = {
    id: "a1",
    title: "New account",
    type: "new_account",
    severity: "high",
    createdAt: "",
    acknowledged: true,
  } as unknown as MonitoringAlert;
  render(<AlertRow alert={alert} />);
  fireEvent.press(screen.getByLabelText(/^Read\. New account\./));
  expect(router.push).toHaveBeenCalledWith("/monitoring/alerts/a1");
  screen.rerender(
    <AlertRow alert={{ ...alert, acknowledged: false, bureau: "equifax" }} />,
  );
  expect(screen.getByLabelText(/^New\. .*Equifax/)).toBeTruthy();
});

it("reads the gauge's change, and no band when the label is hidden", () => {
  render(<ScoreGauge score={700} change={5} showLabel={false} />);
  expect(screen.getByLabelText("Credit score 700, change 5")).toBeTruthy();
});
