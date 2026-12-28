import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { router } from "expo-router";
import CreditBuilderScreen from "../../../app/credit-builder/index";
import CreditBuilderLoanScreen from "../../../app/credit-builder/loan";
import SecuredCardScreen from "../../../app/credit-builder/secured-card";
import AuthorizedUserScreen from "../../../app/credit-builder/authorized-user";
import CreditMixScreen from "../../../app/credit-builder/mix";
import CreditFreezeScreen from "../../../app/credit-builder/freeze";
import IdentityTheftScreen from "../../../app/credit-builder/identity-theft";
import UploadCreditReportScreen from "../../../app/credit-builder/reports/upload";
import {
  creditRepairApi,
  type CreditAccount,
} from "../../services/api/creditRepair";
import {
  creditFreezeApi,
  identityTheftApi,
  type BureauFreeze,
} from "../../services/api/creditBuilder";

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

describe("credit builder hub", () => {
  it("opens each tool", () => {
    render(<CreditBuilderScreen />);
    fireEvent.press(screen.getByText("Credit freeze"));
    expect(router.push).toHaveBeenCalledWith("/credit-builder/freeze");
    fireEvent.press(screen.getByLabelText("Help"));
    expect(router.push).toHaveBeenLastCalledWith("/help");
  });
});

describe("credit builder loan", () => {
  const enter = (
    payment: string,
    months: string,
    payout: string,
    fees = "",
  ) => {
    fireEvent.changeText(screen.getByLabelText("Monthly payment ($)"), payment);
    fireEvent.changeText(screen.getByLabelText("Number of months"), months);
    fireEvent.changeText(screen.getByLabelText("Total fees ($)"), fees);
    fireEvent.changeText(
      screen.getByLabelText("Amount you get back at the end ($)"),
      payout,
    );
  };

  it("works out the cost only from the terms entered", () => {
    render(<CreditBuilderLoanScreen />);
    expect(screen.queryByText(/would cost you/)).toBeNull();
    enter("50", "12", "560", "10");
    expect(screen.getByText("This loan would cost you $50.")).toBeTruthy();
    expect(screen.getByText(/You would pay \$610 in all/)).toBeTruthy();
  });

  it("questions figures that would return more than was paid", () => {
    render(<CreditBuilderLoanScreen />);
    enter("50", "12", "900");
    expect(screen.getByText(/Check the figures/)).toBeTruthy();
  });
});

it("checks a secured card offer from the figures entered", () => {
  render(<SecuredCardScreen />);
  expect(screen.getByText(/Enter a deposit/)).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText("Deposit ($)"), "200");
  fireEvent.changeText(screen.getByLabelText("Annual fee ($)"), "25");
  fireEvent.changeText(screen.getByLabelText("Credit limit ($)"), "200");
  fireEvent.changeText(
    screen.getByLabelText("What you plan to charge each month ($)"),
    "50",
  );
  expect(screen.getByText(/You would need \$225 to start/)).toBeTruthy();
  expect(screen.getByText(/25% of the limit/)).toBeTruthy();
});

it("counts authorized user checks and says they are not saved", () => {
  render(<AuthorizedUserScreen />);
  const check = "The account has no late payments";
  fireEvent.press(screen.getByText(check));
  expect(
    screen.getByText("1 of 5 confirmed. This list is not saved."),
  ).toBeTruthy();
  fireEvent.press(screen.getByText(check));
  expect(
    screen.getByText("0 of 5 confirmed. This list is not saved."),
  ).toBeTruthy();
});

describe("credit mix", () => {
  const withTypes = (types: string[]) =>
    jest.spyOn(creditRepairApi, "getAccounts").mockResolvedValue({
      success: true,
      data: { accounts: types.map((type) => ({ type }) as CreditAccount) },
    } as Awaited<ReturnType<typeof creditRepairApi.getAccounts>>);

  it("counts the accounts on the report by kind", async () => {
    withTypes(["Credit Card", "revolving", "mortgage", "mystery"]);
    render(<CreditMixScreen />);
    await screen.findByLabelText("On your report: 2 accounts");
    expect(screen.getByLabelText("On your report: 1 account")).toBeTruthy();
    expect(
      screen.getByText("1 more could not be sorted into a kind."),
    ).toBeTruthy();
  });

  it("does not read an empty report as having no credit", async () => {
    withTypes([]);
    render(<CreditMixScreen />);
    await screen.findByText("No accounts on your report yet");
    expect(screen.queryByLabelText(/On your report/)).toBeNull();
    fireEvent.press(screen.getByText("See your credit reports"));
    expect(router.push).toHaveBeenCalledWith("/reports");
  });

  it("retries after a failure", async () => {
    const get = jest
      .spyOn(creditRepairApi, "getAccounts")
      .mockResolvedValue(failed);
    render(<CreditMixScreen />);
    await screen.findByText("We could not load the accounts on your report.");
    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    await screen.findByText("We could not load the accounts on your report.");
  });
});

describe("credit freeze record", () => {
  const bureau = (
    id: BureauFreeze["id"],
    freezeStatus: BureauFreeze["freezeStatus"],
  ) =>
    ({
      id,
      freezeStatus,
      lastUpdated: freezeStatus === "frozen" ? "2026-03-02" : null,
      confirmationNumber: freezeStatus === "frozen" ? "ABC" : null,
    }) as BureauFreeze;

  const withBureaus = (bureaus: BureauFreeze[]) =>
    jest.spyOn(creditFreezeApi, "getStatus").mockResolvedValue({
      success: true,
      data: { bureaus },
    } as Awaited<ReturnType<typeof creditFreezeApi.getStatus>>);

  it("shows what was recorded and says it is not the bureau's answer", async () => {
    withBureaus([bureau("equifax", "frozen"), bureau("experian", "unknown")]);
    render(<CreditFreezeScreen />);
    await screen.findByText("Frozen at some bureaus");
    expect(screen.getByText(/cannot read your\s+freeze status/)).toBeTruthy();
    expect(screen.getByLabelText("Recorded on: Mar 2, 2026")).toBeTruthy();
    expect(screen.getByLabelText("Confirmation number: ABC")).toBeTruthy();
    expect(screen.getByLabelText("Your record: Not recorded")).toBeTruthy();
  });

  it.each([
    ["Frozen at all three bureaus", "frozen"],
    ["No freezes recorded", "unfrozen"],
  ] as const)("says %s", async (title, status) => {
    withBureaus([
      bureau("equifax", status),
      bureau("experian", status),
      bureau("transunion", status),
    ]);
    render(<CreditFreezeScreen />);
    await screen.findByText(title);
  });

  it("records a freeze and a lift", async () => {
    withBureaus([bureau("equifax", "unknown"), bureau("experian", "frozen")]);
    const record = jest.spyOn(creditFreezeApi, "record").mockResolvedValue({
      success: true,
    } as Awaited<ReturnType<typeof creditFreezeApi.record>>);
    render(<CreditFreezeScreen />);
    await screen.findByText("Frozen at some bureaus");
    fireEvent.changeText(
      screen.getByLabelText("Equifax confirmation number (optional)"),
      " C1 ",
    );
    fireEvent.press(
      screen.getByLabelText("Record that I froze my Equifax report"),
    );
    await screen.findByText("Your Equifax record is saved.");
    expect(record).toHaveBeenCalledWith({
      bureau: "equifax",
      status: "frozen",
      confirmationNumber: "C1",
    });
    fireEvent.press(
      screen.getByLabelText("Record that I lifted my Experian freeze"),
    );
    await screen.findByText("Your Experian record is saved.");
    expect(record).toHaveBeenLastCalledWith({
      bureau: "experian",
      status: "unfrozen",
    });
  });

  it("never says saved when the save failed", async () => {
    withBureaus([bureau("equifax", "unknown")]);
    jest.spyOn(creditFreezeApi, "record").mockResolvedValue(failed);
    render(<CreditFreezeScreen />);
    await screen.findByText("No freezes recorded");
    fireEvent.press(
      screen.getByLabelText("Record that I froze my Equifax report"),
    );
    await screen.findByText("We couldn't save that. Please try again.");
    expect(screen.queryByText(/record is saved/)).toBeNull();
  });

  it("retries after a failed load", async () => {
    const get = jest
      .spyOn(creditFreezeApi, "getStatus")
      .mockResolvedValue(failed);
    render(<CreditFreezeScreen />);
    await screen.findByText("We could not load what you have recorded.");
    expect(screen.queryByText("No freezes recorded")).toBeNull();
    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    await screen.findByText("We could not load what you have recorded.");
  });
});

describe("identity theft checklist", () => {
  const withAccounts = (accounts: unknown[]) =>
    jest.spyOn(identityTheftApi, "getReportedAccounts").mockResolvedValue({
      success: true,
      data: { accounts },
    } as Awaited<ReturnType<typeof identityTheftApi.getReportedAccounts>>);

  it("counts ticks, says they are not saved, and links the tools", async () => {
    withAccounts([]);
    render(<IdentityTheftScreen />);
    await screen.findByText(/None are recorded/);
    fireEvent.press(screen.getByText("Place a fraud alert"));
    expect(
      screen.getByText(/1 of 10 steps ticked. Ticks are not saved/),
    ).toBeTruthy();
    fireEvent.press(screen.getByText("Place a fraud alert"));
    expect(screen.getByText(/0 of 10 steps ticked/)).toBeTruthy();
    fireEvent.press(screen.getByText("Credit freeze"));
    expect(router.push).toHaveBeenCalledWith("/credit-builder/freeze");
    fireEvent.press(screen.getByText("Start a dispute"));
    expect(router.push).toHaveBeenLastCalledWith("/dispute/create");
  });

  it("lists the recorded accounts, with an amount only when there is one", async () => {
    withAccounts([
      {
        id: "1",
        creditor: "Bank A",
        type: "credit_card",
        status: "reported",
        amountOwed: 120,
      },
      { id: "2", creditor: "Bank B", type: "loan", status: "resolved" },
    ]);
    render(<IdentityTheftScreen />);
    await screen.findByLabelText("Bank A: credit card, reported, $120");
    expect(screen.getByLabelText("Bank B: loan, resolved")).toBeTruthy();
  });

  it("does not read a failed load as no fraud", async () => {
    const get = jest
      .spyOn(identityTheftApi, "getReportedAccounts")
      .mockResolvedValue(failed);
    render(<IdentityTheftScreen />);
    await screen.findByText(
      "We could not load the accounts you have reported.",
    );
    expect(screen.queryByText(/None are recorded/)).toBeNull();
    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    await screen.findByText(
      "We could not load the accounts you have reported.",
    );
  });
});

it("says report upload is not available and offers what works", () => {
  render(<UploadCreditReportScreen />);
  expect(screen.getByText("Report upload is not available yet")).toBeTruthy();
  fireEvent.press(screen.getByText("See your credit reports"));
  expect(router.push).toHaveBeenCalledWith("/reports");
  fireEvent.press(screen.getByText("Start a dispute"));
  expect(router.push).toHaveBeenLastCalledWith("/dispute/create");
});
