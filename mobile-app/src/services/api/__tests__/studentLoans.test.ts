/** Row mapping, and failures that stay failures instead of empty lists. */

const mockApi = {
  get: jest.fn(),
  post: jest.fn(),
  patch: jest.fn(),
  delete: jest.fn(),
};
jest.mock("../client", () => ({
  api: {
    get: (...args: unknown[]) => mockApi.get(...args),
    post: (...args: unknown[]) => mockApi.post(...args),
    patch: (...args: unknown[]) => mockApi.patch(...args),
    delete: (...args: unknown[]) => mockApi.delete(...args),
  },
}));

import {
  studentLoansApi,
  summarizeLoans,
  type CreateLoanInput,
  type StudentLoan,
} from "../studentLoans";

const row = {
  loan_id: "L-1",
  loan_type: "private",
  servicer_name: "Example Servicing",
  current_balance: "1000.50",
  interest_rate: "4.5",
  loan_status: "in_repayment",
  disbursement_date: "2020-01-02",
};
const loan: StudentLoan = {
  loanId: "L-1",
  loanType: "private",
  servicer: "Example Servicing",
  currentBalance: 1000.5,
  originalPrincipal: null,
  interestRate: 4.5,
  originationDate: "2020-01-02",
  status: "in_repayment",
};
const refused = { success: false, error: { code: "HTTP_500", message: "No" } };
const silent = { success: false };

beforeEach(() => jest.clearAllMocks());

describe("getLoans", () => {
  it("maps the server's rows, decimal strings included", async () => {
    mockApi.get.mockResolvedValue({
      success: true,
      data: {
        loans: [
          row,
          { ...row, id: "k", current_balance: null, interest_rate: "n/a" },
        ],
      },
    });
    const { data, error } = await studentLoansApi.getLoans();
    expect(error).toBeUndefined();
    expect(data[0]).toEqual(loan);
    expect(data[1]).toMatchObject({
      id: "k",
      currentBalance: null,
      interestRate: null,
    });
  });

  it("reports a failure and an unreadable answer", async () => {
    mockApi.get.mockResolvedValueOnce(refused);
    expect(await studentLoansApi.getLoans()).toEqual({ data: [], error: "No" });
    mockApi.get.mockResolvedValueOnce({ success: true, data: {} });
    expect((await studentLoansApi.getLoans()).error).toMatch(/could not load/);
  });
});

describe("one loan", () => {
  const answer = { success: true, data: { loan } };

  it("passes the saved loan through", async () => {
    mockApi.get.mockResolvedValue(answer);
    mockApi.patch.mockResolvedValue(answer);
    mockApi.post.mockResolvedValue(answer);
    expect(await studentLoansApi.getLoan("k")).toEqual({ data: loan });
    expect(
      await studentLoansApi.updateLoan("k", { interestRate: 4.5 }),
    ).toEqual({ data: loan });
    expect(mockApi.patch).toHaveBeenCalledWith(
      "/student-loans/k",
      { interestRate: 4.5 },
      { offlineSupport: false },
    );
    expect(await studentLoansApi.addLoan({} as CreateLoanInput)).toEqual({
      data: loan,
    });
  });

  it("never reports a refused write as done", async () => {
    mockApi.get.mockResolvedValue(silent);
    mockApi.patch.mockResolvedValue(silent);
    mockApi.post.mockResolvedValue(silent);
    mockApi.delete.mockResolvedValue(silent);
    expect(await studentLoansApi.getLoan("k")).toEqual({
      data: null,
      error: "We could not load that loan.",
    });
    expect((await studentLoansApi.updateLoan("k", {})).data).toBeNull();
    expect(
      (await studentLoansApi.addLoan({} as CreateLoanInput)).data,
    ).toBeNull();
    expect(await studentLoansApi.deleteLoan("k")).toEqual({
      success: false,
      error: "We could not remove that loan.",
    });
  });

  it("deletes without queueing offline", async () => {
    mockApi.delete.mockResolvedValue({ success: true });
    expect(await studentLoansApi.deleteLoan("k")).toEqual({ success: true });
    expect(mockApi.delete).toHaveBeenCalledWith("/student-loans/k", {
      offlineSupport: false,
    });
  });
});

it("offers no eligibility check and no plan comparison", () => {
  expect(studentLoansApi).not.toHaveProperty("checkEligibility");
  expect(studentLoansApi).not.toHaveProperty("generateStrategies");
});

describe("summarizeLoans", () => {
  it("weights the rate by balance and leaves out unknown rates", () => {
    const loans = [
      { ...loan, currentBalance: 1000, interestRate: 2 },
      { ...loan, currentBalance: 3000, interestRate: 6 },
      { ...loan, currentBalance: 500, interestRate: null },
    ];
    expect(summarizeLoans(loans)).toEqual({
      loanCount: 3,
      totalDebt: 4500,
      weightedInterestRate: 5,
    });
  });

  it("gives no rate when no balance is known", () => {
    const loans = [{ ...loan, currentBalance: null }];
    expect(summarizeLoans(loans).weightedInterestRate).toBeNull();
  });
});
