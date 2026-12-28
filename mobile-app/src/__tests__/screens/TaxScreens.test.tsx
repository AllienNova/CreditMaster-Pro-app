/**
 * The six tax screens: what they send, what they show, and what they no longer
 * invent (a $300,000 California filer, sample documents and deductions, a
 * year-over-year history, reminders nobody stored).
 */

import React from "react";
import { Alert } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import * as DocumentPicker from "expo-document-picker";
import { supabase } from "../../services/supabase";
import TaxOverviewScreen from "../../../app/tax/index";
import TaxScenariosScreen from "../../../app/tax/scenarios";
import TaxCalendarScreen, {
  currentPaymentYear,
} from "../../../app/tax/calendar";
import TaxOptimizerScreen from "../../../app/tax/optimizer";
import DeductionsScreen from "../../../app/tax/deductions";
import TaxDocumentsScreen from "../../../app/tax/documents";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockDelete = jest.fn();
jest.mock("../../services/api/client", () => ({
  API_BASE_URL: "https://test/api",
  api: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}));

const ok = (data: unknown) => ({ success: true, data });
const failed = (message?: string) => ({
  success: false,
  error: message ? { message, code: "HTTP_500" } : undefined,
});
const thisYear = new Date().getFullYear();
let alertSpy: jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

/** Presses the last alert's button with this label. */
const pressAlert = async (label: string) => {
  const buttons = alertSpy.mock.calls.at(-1)?.[2];
  await act(async () => {
    await buttons?.find(({ text }) => text === label)?.onPress?.();
  });
};
const press = (name: string | RegExp) =>
  fireEvent.press(screen.getByLabelText(name));
const type = (name: string | RegExp, value: string) =>
  fireEvent.changeText(screen.getByLabelText(name), value);

beforeEach(() => {
  jest.clearAllMocks();
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});

function fillFigures() {
  type(/Income before tax/, "$95,000");
  press("Single");
  type("State, two letters", "ca");
}

const analysis = {
  stateTaxTableYear: 2024,
  currentProjection: {
    federalIncomeTax: 12070,
    stateIncomeTax: 4500,
    socialSecurityTax: 5890,
    medicareTax: 1378,
    additionalMedicareTax: 0,
    totalTax: 23838,
    effectiveRate: 0.2509,
    federalMarginalRate: 0.22,
    takeHomePay: 71162,
  },
  opportunities: [
    {
      strategyCode: "401k",
      recommendedAction: "Put $24,500 more into your 401(k)",
      potentialTaxSavings: 5390,
      deadline: "2026-12-31T00:00:00.000Z",
    },
  ],
  totalPotentialSavings: 5390,
};

describe("tax estimate", () => {
  it("asks for nothing until figures are entered", () => {
    render(<TaxOverviewScreen />);
    expect(mockPost).not.toHaveBeenCalled();
    expect(screen.queryByText("Total tax")).toBeNull();
  });

  it.each([
    [() => undefined, /Enter your income/],
    [() => type(/Income before tax/, "abc"), /Enter your income/],
    [() => type(/Income before tax/, "50000"), /filing status/],
    [
      () => {
        type(/Income before tax/, "50000");
        press("Single");
      },
      /two letters$/,
    ],
    [
      () => {
        fillFigures();
        type(/into an HSA/, "-1");
      },
      /contributions as numbers/,
    ],
  ])("says what is missing (%#)", (fill, message) => {
    render(<TaxOverviewScreen />);
    fill();
    press("Estimate my tax");
    expect(screen.getByText(message)).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("sends what was typed and labels the result with it", async () => {
    mockPost.mockResolvedValue(ok(analysis));
    render(<TaxOverviewScreen />);
    fillFigures();
    type(/401\(k\)/, "1,000");
    type(/traditional IRA/, "500");
    press(/high-deductible/);
    press("Estimate my tax");
    expect(await screen.findByText("$23,838")).toBeTruthy();
    expect(mockPost).toHaveBeenCalledWith("/tax/analyze", {
      grossIncome: 95000,
      filingStatus: "single",
      stateOfResidence: "CA",
      ytd401kContribution: 1000,
      ytdIraContribution: 500,
      ytdHsaContribution: 0,
      hasHdhp: true,
      taxYear: thisYear,
    });
    expect(
      screen.getByText(/figures you entered: \$95,000 income, single, CA/),
    ).toBeTruthy();
    // 5,890 + 1,378
    expect(screen.getByText("$7,268")).toBeTruthy();
    expect(screen.getByText(/Deadline: December 31, 2026/)).toBeTruthy();
  });

  it("shows the server's reason, then retries the same figures", async () => {
    mockPost.mockResolvedValueOnce(failed("Over the limit"));
    mockPost.mockResolvedValueOnce(ok({ ...analysis, opportunities: [] }));
    render(<TaxOverviewScreen />);
    fillFigures();
    press("Estimate my tax");
    expect(await screen.findByText("Over the limit")).toBeTruthy();
    press("Try again");
    expect(await screen.findByText(/no unused contribution/)).toBeTruthy();
    expect(mockPost.mock.calls[1]).toEqual(mockPost.mock.calls[0]);
  });

  it("links to the other tools", () => {
    render(<TaxOverviewScreen />);
    press("Payment dates");
    expect(mockPush).toHaveBeenCalledWith("/tax/calendar");
  });
});

describe("tax what-ifs", () => {
  const result = (name: string, totalTax: number) => ({
    name,
    taxableIncome: 70000,
    federalTax: 10000,
    stateTax: 4000,
    totalTax,
    effectiveRate: 0.2,
    marginalRate: 0.22,
    takeHomePay: 95000 - totalTax,
  });

  it("compares with the entered figures through the server", async () => {
    mockPost.mockResolvedValue(
      ok({
        results: [
          result("As entered", 23838),
          result("What-if 1", 22738),
          result("Sell", 24838),
          result("Same", 23838),
        ],
        taxYear: 2026,
        stateTaxTableYear: 2024,
      }),
    );
    render(<TaxScenariosScreen />);
    fillFigures();
    type("Extra into a traditional 401(k)", "5,000");
    press("Compare");
    expect(await screen.findByText("$1,100 less")).toBeTruthy();
    expect(screen.getByText("$1,000 more")).toBeTruthy();
    expect(screen.getByText("No change")).toBeTruthy();
    const [url, body] = mockPost.mock.calls[0];
    expect(url).toBe("/tax/scenarios/compare");
    expect(body.base.grossIncome).toBe(95000);
    expect(body.scenarios[0]).toEqual({ name: "As entered" });
    expect(body.scenarios[1]).toMatchObject({
      name: "What-if 1",
      additional401k: 5000,
      rothConversion: 0,
    });
  });

  it("adds, names and removes what-ifs, and rejects bad amounts", async () => {
    render(<TaxScenariosScreen />);
    fillFigures();
    press("Add another what-if");
    type("Name of what-if 2", "");
    press("Compare");
    expect(screen.getByText(/Give every what-if a name/)).toBeTruthy();
    press("Remove this what-if");
    type("Gifts to charity", "-5");
    press("Compare");
    expect(screen.getByText(/0 or more/)).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
    type("Gifts to charity", "5");
    mockPost.mockResolvedValue(failed());
    press("Compare");
    expect(await screen.findByText(/Something went wrong/)).toBeTruthy();
  });
});

describe("tax payment dates", () => {
  const calendar = {
    year: 2026,
    profileMissing: true,
    deadlines: [
      { quarter: 1, date: "2020-04-15", incomePeriod: "January 1 to March 31" },
      {
        quarter: 4,
        date: "2099-01-15",
        incomePeriod: "September 1 to December 31",
      },
    ],
    events: [] as { id: string; date: string; description: string }[],
  };

  it("shows real dates and says why there is no amount", async () => {
    mockGet.mockResolvedValue(ok(calendar));
    render(<TaxCalendarScreen />);
    expect(await screen.findByText("April 15, 2020 (passed)")).toBeTruthy();
    expect(screen.getByText("January 15, 2099")).toBeTruthy();
    press("Estimate my tax");
    expect(mockPush).toHaveBeenCalledWith("/tax");
  });

  it("shows the amount on file, and changes year", async () => {
    mockGet.mockResolvedValue(
      ok({
        ...calendar,
        profileMissing: false,
        events: [
          { id: "q4", date: "2099-01-15T00:00:00Z", description: "Pay $2,000" },
        ],
      }),
    );
    render(<TaxCalendarScreen />);
    expect(await screen.findByText("Pay $2,000")).toBeTruthy();
    const nextYear = currentPaymentYear() + 1;
    press(String(nextYear));
    await waitFor(() =>
      expect(mockGet).toHaveBeenLastCalledWith(
        `/tax/calendar?year=${nextYear}`,
      ),
    );
    await screen.findByText("Pay $2,000");
  });

  it("shows an error, not sample dates", async () => {
    mockGet.mockResolvedValue(failed("Failed to build tax calendar"));
    render(<TaxCalendarScreen />);
    expect(await screen.findByText(/Failed to build/)).toBeTruthy();
  });

  it("keeps last year first until its January payment has passed", () => {
    expect(currentPaymentYear(new Date(2027, 0, 10))).toBe(2026);
    expect(currentPaymentYear(new Date(2027, 0, 19))).toBe(2027);
    expect(currentPaymentYear(new Date(2027, 5, 1))).toBe(2027);
  });
});

describe("tax tips", () => {
  const tip = {
    id: "tip-1",
    title: "Add to your IRA",
    summary: "You have room left",
    estimatedTaxSavings: 900,
    actionSteps: [{ title: "Open the account" }],
  };

  it("shows steps on request and hides a tip once the server agrees", async () => {
    mockGet.mockResolvedValue(ok({ recommendations: [tip] }));
    render(<TaxOptimizerScreen />);
    expect(await screen.findByText("About $900 less tax")).toBeTruthy();
    press("Show steps for Add to your IRA");
    expect(screen.getByText(/Open the account/)).toBeTruthy();

    mockPost.mockResolvedValueOnce(failed("no"));
    press("Hide Add to your IRA");
    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    expect(screen.getByText("Add to your IRA")).toBeTruthy();

    mockPost.mockResolvedValueOnce(ok({}));
    press("Hide Add to your IRA");
    expect(await screen.findByText("No tips now")).toBeTruthy();
    expect(screen.queryByText(/Year-over-Year/)).toBeNull();
  });

  it("tells missing details apart from nothing found", async () => {
    mockGet.mockResolvedValue(
      ok({ recommendations: [], profileMissing: true }),
    );
    render(<TaxOptimizerScreen />);
    expect(await screen.findByText("No tax details on file")).toBeTruthy();
    press("Estimate my tax");
    expect(mockPush).toHaveBeenCalledWith("/tax");
  });

  it("shows a failed load as an error, not as no tips", async () => {
    mockGet.mockResolvedValue(failed("Could not load"));
    render(<TaxOptimizerScreen />);
    expect(await screen.findByText(/Could not load/)).toBeTruthy();
    expect(screen.queryByText("No tips now")).toBeNull();
  });
});

describe("deductions", () => {
  const item = {
    id: "d1",
    category: "charitable",
    name: "Food bank",
    amount: 700,
    date: `${thisYear}-03-04`,
  };
  const categories = [
    {
      id: "charitable",
      name: "Charitable donations",
      currentTotal: 700,
      items: [item],
    },
    {
      id: "state_local_tax",
      name: "State & local taxes",
      currentTotal: 0,
      items: [],
      maxDeductible: 40400,
    },
  ];
  const summary = {
    itemizedVsStandard: {
      itemizedTotal: 700,
      standardDeduction: 16100,
      recommendation: "standard",
      savings: 15400,
    },
    filingStatusAssumed: true,
    notes: ["Medical bills are left out."],
  };
  const serve = (list: unknown, comparison: unknown) =>
    mockGet.mockImplementation(async (url: string) =>
      url.includes("summary") ? comparison : list,
    );

  it("compares recorded deductions with the server's figures", async () => {
    serve(ok({ categories }), ok(summary));
    render(<DeductionsScreen />);
    expect(await screen.findByText("$16,100")).toBeTruthy();
    expect(screen.getByText(/larger$/)).toBeTruthy();
    expect(screen.getByText(/By \$15,400/)).toBeTruthy();
    expect(screen.getByText(/single person/)).toBeTruthy();
    expect(screen.getByText("Medical bills are left out.")).toBeTruthy();
    expect(screen.queryByText("United Way")).toBeNull();
  });

  it("says so when there are none, and shows a limit when there is one", async () => {
    serve(
      ok({ categories: [] }),
      ok({ ...summary, filingStatusAssumed: false }),
    );
    const { unmount } = render(<DeductionsScreen />);
    expect(
      await screen.findByText(`No deductions for ${thisYear}`),
    ).toBeTruthy();
    unmount();
    serve(
      ok({
        categories: [{ ...categories[1], items: [{ ...item, id: "d2" }] }],
      }),
      ok({
        ...summary,
        itemizedVsStandard: {
          ...summary.itemizedVsStandard,
          recommendation: "itemize",
        },
      }),
    );
    render(<DeductionsScreen />);
    expect(await screen.findByText("$40,400")).toBeTruthy();
    expect(screen.getByText(/recorded deductions are larger/)).toBeTruthy();
  });

  it("keeps the list when only the comparison fails", async () => {
    serve(ok({ categories }), failed("No figures"));
    render(<DeductionsScreen />);
    expect(await screen.findByText(/could not compare/)).toBeTruthy();
    expect(screen.getByText("Food bank")).toBeTruthy();
  });

  it("shows an error when the list fails", async () => {
    serve(failed("Failed to load"), ok(summary));
    render(<DeductionsScreen />);
    expect(await screen.findByText(/Failed to load/)).toBeTruthy();
    expect(screen.queryByText("Food bank")).toBeNull();
  });

  it("saves a valid deduction and shows the year it was filed under", async () => {
    serve(ok({ categories }), ok(summary));
    render(<DeductionsScreen />);
    fireEvent.press(await screen.findByLabelText("Add a deduction"));
    const expectProblem = (message: RegExp) => {
      press("Save deduction");
      expect(screen.getByText(message)).toBeTruthy();
    };
    expectProblem(/Choose a category/);
    press("Charitable donations");
    expectProblem(/Enter a description/);
    type("Description", "Library");
    expectProblem(/number above 0/);
    type("Amount", "1,250.50");
    type("Date paid", "yesterday");
    expectProblem(/as YYYY-MM-DD/);
    type("Date paid", "1999-01-01");
    expectProblem(/must be in/);
    expect(mockPost).not.toHaveBeenCalled();

    type("Date paid", `${thisYear - 1}-05-06`);
    mockPost.mockResolvedValueOnce(failed("Server down"));
    press("Save deduction");
    expect(await screen.findByText("Not saved. Server down")).toBeTruthy();

    mockPost.mockResolvedValueOnce(ok({ id: "d9" }));
    press("Save deduction");
    await waitFor(() =>
      expect(mockGet).toHaveBeenCalledWith(
        `/tax/deductions/summary?year=${thisYear - 1}`,
      ),
    );
    expect(mockPost).toHaveBeenLastCalledWith("/tax/deductions", {
      category: "charitable",
      name: "Library",
      amount: 1250.5,
      date: `${thisYear - 1}-05-06`,
    });
    await screen.findByLabelText("Add a deduction");
  });

  it("reloads after saving in the year on screen, and can cancel", async () => {
    serve(ok({ categories }), ok(summary));
    render(<DeductionsScreen />);
    fireEvent.press(await screen.findByLabelText("Add a deduction"));
    press("Cancel");
    press("Add a deduction");
    press("Charitable donations");
    type("Description", "Library");
    type("Amount", "10");
    mockPost.mockResolvedValueOnce(ok({ id: "d9" }));
    press("Save deduction");
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(4));
  });

  it("only drops a deduction the server deleted", async () => {
    serve(ok({ categories }), ok(summary));
    render(<DeductionsScreen />);
    fireEvent.press(await screen.findByLabelText("Delete Food bank"));
    mockDelete.mockResolvedValueOnce(failed("no"));
    await pressAlert("Delete");
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Not deleted",
      expect.stringContaining("Food bank"),
    );
    expect(screen.getByText("Food bank")).toBeTruthy();

    press("Delete Food bank");
    mockDelete.mockResolvedValueOnce(ok({}));
    serve(ok({ categories: [] }), ok(summary));
    await pressAlert("Delete");
    expect(mockDelete).toHaveBeenLastCalledWith("/tax/deductions/d1");
    expect(screen.queryByText("Food bank")).toBeNull();
  });
});

describe("tax documents", () => {
  const w2 = {
    id: "doc-1",
    documentType: "w2",
    documentName: "employer.pdf",
    taxYear: thisYear,
    isVerified: false,
    createdAt: "2026-02-01T00:00:00Z",
    extractedData: {
      fields: { employeeSSN: "SECRET-ID", wages: 84320.5, taxYear: 2026 },
    },
  };
  const pick = (asset: object | null) =>
    (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
      canceled: asset === null,
      assets: asset ? [asset] : null,
    });
  const signIn = (session: object | null) =>
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session },
    });
  const file = { uri: "file:///a.pdf", name: "a.pdf", size: 1000 };
  const mockFetch = jest.fn();
  const originalFetch = global.fetch;
  beforeEach(() => {
    global.fetch = mockFetch;
    signIn({ access_token: "test-token" });
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("shows an error, never sample documents", async () => {
    mockGet.mockResolvedValue(failed("Failed to load documents"));
    render(<TaxDocumentsScreen />);
    expect(await screen.findByText(/Failed to load documents/)).toBeTruthy();
    expect(screen.queryByText(/Red_Cross/)).toBeNull();
  });

  it("says so when there are none, and changes year", async () => {
    mockGet.mockResolvedValue(ok({ documents: [] }));
    render(<TaxDocumentsScreen />);
    await screen.findByText(`No documents for ${thisYear}`);
    press(String(thisYear - 1));
    expect(
      await screen.findByText(`No documents for ${thisYear - 1}`),
    ).toBeTruthy();
  });

  it("shows amounts but not ID numbers, and records a check", async () => {
    mockGet.mockResolvedValue(
      ok({
        documents: [
          w2,
          {
            ...w2,
            id: "doc-2",
            documentType: "x",
            documentName: "blur.jpg",
            isVerified: true,
            extractedData: undefined,
          },
        ],
      }),
    );
    render(<TaxDocumentsScreen />);
    expect(await screen.findByText("$84,320.50")).toBeTruthy();
    expect(screen.queryByText(/SECRET-ID/)).toBeNull();
    expect(screen.getByText(/could not read any amounts/)).toBeTruthy();
    expect(screen.getByText(/Type not recognized/)).toBeTruthy();

    mockPost.mockResolvedValueOnce(failed("no"));
    press("Amounts are right for employer.pdf");
    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith("Not saved", "no"),
    );
    mockPost.mockResolvedValueOnce(ok({}));
    press("Amounts are right for employer.pdf");
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    await screen.findByText("$84,320.50");
  });

  it("only drops a document the server deleted", async () => {
    mockGet.mockResolvedValueOnce(ok({ documents: [w2] }));
    render(<TaxDocumentsScreen />);
    fireEvent.press(await screen.findByLabelText("Delete employer.pdf"));
    mockDelete.mockResolvedValueOnce(failed("Server down"));
    await pressAlert("Delete");
    expect(alertSpy).toHaveBeenLastCalledWith("Not deleted", "Server down");
    expect(screen.getByText("employer.pdf")).toBeTruthy();

    press("Delete employer.pdf");
    mockDelete.mockResolvedValueOnce(ok({}));
    mockGet.mockResolvedValueOnce(ok({ documents: [] }));
    await pressAlert("Delete");
    expect(screen.queryByText("employer.pdf")).toBeNull();
  });

  it("uploads with the reader's token and reloads", async () => {
    mockGet.mockResolvedValue(ok({ documents: [] }));
    pick(file);
    mockFetch.mockResolvedValue({ ok: true });
    render(<TaxDocumentsScreen />);
    fireEvent.press(await screen.findByLabelText("Upload a document"));
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toMatch(/\/tax\/documents\/upload$/);
    // No content type: fetch must add the form's own boundary.
    expect(options.headers).toEqual({ Authorization: "Bearer test-token" });
    await screen.findByText(/No documents for/);
  });

  it("says why an upload failed", async () => {
    mockGet.mockResolvedValue(ok({ documents: [] }));
    render(<TaxDocumentsScreen />);
    const upload = await screen.findByLabelText("Upload a document");
    const expectAlert = async (title: string, message: string | RegExp) => {
      fireEvent.press(upload);
      await waitFor(() =>
        expect(alertSpy).toHaveBeenLastCalledWith(
          title,
          expect.stringMatching(message),
        ),
      );
    };
    pick({ ...file, size: 11 * 1024 * 1024 });
    await expectAlert("File too large", /10 MB/);
    pick(file);
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ message: "Wrong type" }),
    });
    await expectAlert("Not uploaded", "Wrong type");
    mockFetch.mockRejectedValueOnce(new Error("offline"));
    await expectAlert("Not uploaded", /Something went wrong/);
    signIn(null);
    await expectAlert("Not uploaded", /Sign in again/);
  });

  it("does nothing when no file is chosen", async () => {
    mockGet.mockResolvedValue(ok({ documents: [] }));
    pick(null);
    render(<TaxDocumentsScreen />);
    await act(async () => {
      fireEvent.press(await screen.findByLabelText("Upload a document"));
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
