import React from "react";
import { Alert, type AlertButton } from "react-native";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { router } from "expo-router";
import StudentLoansScreen from "../../../app/student-loans/index";
import StudentLoanScreen from "../../../app/student-loans/[id]";
import LoanProgramsScreen from "../../../app/loans/programs";
import LoanCalculatorScreen, {
  fixedRepayment,
} from "../../../app/loans/calculator";
import {
  studentLoansApi,
  type StudentLoan,
} from "../../services/api/studentLoans";

jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));

const loan: StudentLoan = {
  id: "row-1",
  loanId: "L-1",
  loanType: "federal_perkins",
  servicer: "Example Servicing",
  currentBalance: 10000,
  originalPrincipal: null,
  interestRate: 5,
  originationDate: null,
  status: "in_repayment",
};

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  mockParams = {};
});

describe("student loans list", () => {
  it("shows a failed load as an error, not as no loans, and retries", async () => {
    const getLoans = jest
      .spyOn(studentLoansApi, "getLoans")
      .mockResolvedValue({
        data: [],
        error: "We could not load your student loans.",
      });
    render(<StudentLoansScreen />);
    expect(screen.getByTestId("student-loans-loading")).toBeTruthy();
    await screen.findByTestId("student-loans-error");
    expect(screen.queryByTestId("student-loans-empty")).toBeNull();
    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() => expect(getLoans).toHaveBeenCalledTimes(2));
    await screen.findByTestId("student-loans-error");
  });

  it("says when no loan is tracked and links the guide", async () => {
    jest.spyOn(studentLoansApi, "getLoans").mockResolvedValue({ data: [] });
    render(<StudentLoansScreen />);
    await screen.findByText("No loans tracked yet");
    fireEvent.press(screen.getByText("Open the student loan guide"));
    expect(router.push).toHaveBeenCalledWith("/loans/programs");
    fireEvent.press(screen.getByText("Loan calculator"));
    expect(router.push).toHaveBeenCalledWith("/loans/calculator");
    fireEvent.press(screen.getByText("Student loan guide"));
    expect(router.push).toHaveBeenLastCalledWith("/loans/programs");
  });

  it("totals what is recorded and names what is missing", async () => {
    jest.spyOn(studentLoansApi, "getLoans").mockResolvedValue({
      data: [
        loan,
        {
          ...loan,
          id: undefined,
          loanId: "L-2",
          servicer: "",
          currentBalance: null,
          interestRate: null,
        },
      ],
    });
    render(<StudentLoansScreen />);
    await screen.findByLabelText("Loans tracked: 2");
    expect(
      screen.getByLabelText("Total of recorded balances: $10,000"),
    ).toBeTruthy();
    expect(
      screen.getByLabelText("Average rate, weighted by balance: 5%"),
    ).toBeTruthy();
    expect(screen.getByLabelText("Balance: Not recorded")).toBeTruthy();
    expect(screen.getByText("Servicer not recorded")).toBeTruthy();
    // Only a loan the server gave a key for can be opened.
    expect(screen.getAllByText("View or edit")).toHaveLength(1);
    fireEvent.press(screen.getByText("View or edit"));
    expect(router.push).toHaveBeenCalledWith("/student-loans/row-1");
  });
});

describe("one student loan", () => {
  const open = async () => {
    mockParams = { id: "row-1" };
    jest.spyOn(studentLoansApi, "getLoan").mockResolvedValue({ data: loan });
    render(<StudentLoanScreen />);
    await screen.findByText("Correct this loan");
  };

  const confirmStop = (alert: jest.SpyInstance) => {
    fireEvent.press(screen.getByText("Stop tracking"));
    const buttons = alert.mock.calls[0]?.[2] as AlertButton[];
    buttons.find((button) => button.text === "Stop tracking")?.onPress?.();
  };

  it("shows a failed load and retries", async () => {
    const getLoan = jest
      .spyOn(studentLoansApi, "getLoan")
      .mockResolvedValue({ data: null, error: "We could not load that loan." });
    render(<StudentLoanScreen />);
    await screen.findByText("We could not load that loan.");
    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() => expect(getLoan).toHaveBeenCalledTimes(2));
    await screen.findByText("We could not load that loan.");
  });

  it("names what is not recorded", async () => {
    await open();
    expect(
      screen.getByLabelText("Amount first borrowed: Not recorded"),
    ).toBeTruthy();
    expect(screen.getByLabelText("Paid out: Not recorded")).toBeTruthy();
    expect(screen.getByLabelText("Interest rate: 5%")).toBeTruthy();
  });

  it("saves a correction and shows what the server returned", async () => {
    await open();
    const update = jest
      .spyOn(studentLoansApi, "updateLoan")
      .mockResolvedValue({ data: { ...loan, currentBalance: 9000 } });
    fireEvent.press(screen.getByText("Correct this loan"));
    fireEvent.changeText(screen.getByLabelText("Servicer"), " New Servicing ");
    fireEvent.changeText(screen.getByLabelText("Balance ($)"), "9,000");
    fireEvent.changeText(screen.getByLabelText("Interest rate (%)"), "4.5");
    fireEvent.press(screen.getByText("Save changes"));
    await screen.findByLabelText("Balance: $9,000");
    expect(update).toHaveBeenCalledWith("row-1", {
      servicer: "New Servicing",
      currentBalance: 9000,
      interestRate: 4.5,
    });
  });

  it("keeps the form open when saving fails, and refuses a blank balance", async () => {
    await open();
    const update = jest
      .spyOn(studentLoansApi, "updateLoan")
      .mockResolvedValue({
        data: null,
        error: "We could not save your changes.",
      });
    fireEvent.press(screen.getByText("Correct this loan"));
    fireEvent.changeText(screen.getByLabelText("Balance ($)"), "");
    fireEvent.press(screen.getByText("Save changes"));
    expect(update).not.toHaveBeenCalled();
    fireEvent.changeText(screen.getByLabelText("Balance ($)"), "1");
    fireEvent.press(screen.getByText("Save changes"));
    await screen.findByText("We could not save your changes.");
    fireEvent.press(screen.getByText("Cancel"));
    expect(screen.getByLabelText("Balance: $10,000")).toBeTruthy();
  });

  it("stops tracking only after confirmation", async () => {
    await open();
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    const remove = jest
      .spyOn(studentLoansApi, "deleteLoan")
      .mockResolvedValue({ success: true });
    confirmStop(alert);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/student-loans"),
    );
    expect(remove).toHaveBeenCalledWith("row-1");
  });

  it("says so when the loan was not removed", async () => {
    await open();
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    jest
      .spyOn(studentLoansApi, "deleteLoan")
      .mockResolvedValue({
        success: false,
        error: "We could not remove that loan.",
      });
    confirmStop(alert);
    await waitFor(() =>
      expect(alert).toHaveBeenLastCalledWith(
        "Loan not removed",
        "We could not remove that loan.",
      ),
    );
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("loan guide", () => {
  it.each([
    ["Yes, in default", "Rehabilitate the loan"],
    ["No", "Income-driven repayment"],
    ["I am not sure", "Look up your loan status"],
  ])("answers %s with %s", (answer, program) => {
    render(<LoanProgramsScreen />);
    expect(screen.queryByText(program)).toBeNull();
    fireEvent.press(screen.getByText(answer));
    expect(screen.getByText(program)).toBeTruthy();
  });

  it("lists SAVE and Fresh Start only as closed", () => {
    render(<LoanProgramsScreen />);
    expect(
      screen.getByText(/The SAVE plan and the Fresh Start program are closed/),
    ).toBeTruthy();
  });
});

describe("loan calculator", () => {
  it("matches the standard amortization formula", () => {
    // 200,000 at 6% over 30 years is the textbook 1,199.10 a month.
    expect(fixedRepayment(200000, 6, 30).monthly).toBeCloseTo(1199.1, 1);
    expect(fixedRepayment(1200, 0, 1)).toEqual({
      monthly: 100,
      interest: 0,
      total: 1200,
    });
  });

  it("shows nothing until all three are usable", () => {
    render(<LoanCalculatorScreen />);
    fireEvent.changeText(screen.getByLabelText("Balance ($)"), "1200");
    fireEvent.changeText(
      screen.getByLabelText("Interest rate (% a year)"),
      "0",
    );
    fireEvent.changeText(screen.getByLabelText("Years to repay"), "51");
    expect(
      screen.getByText("Enter all three to see the payment."),
    ).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText("Years to repay"), "1");
    expect(screen.getByLabelText("Monthly payment: $100")).toBeTruthy();
    expect(screen.getByLabelText("Total interest: $0")).toBeTruthy();
    fireEvent.press(screen.getByText("Student loan guide"));
    expect(router.push).toHaveBeenCalledWith("/loans/programs");
  });
});
