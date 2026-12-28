/**
 * The four tax pages: what they send, what they show, and what they no longer
 * invent (a $300,000 California filer, browser-side tax maths, sample
 * documents, reminders nobody sent).
 */

import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import TaxOverviewPage from "../page";
import TaxScenariosPage from "../scenarios/page";
import TaxCalendarPage from "../calendar/page";
import TaxDocumentsPage from "../documents/page";
import { currentPaymentYear } from "../_components/format";

const mockPush = jest.fn();
let mockPathname = "/tax";
const mockRouter = { push: (url: string) => mockPush(url) };
jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  usePathname: () => mockPathname,
}));
jest.mock("@/components/tax", () => ({
  TaxDocumentUpload: ({
    taxYear,
    onUploadComplete,
  }: {
    taxYear: number;
    onUploadComplete: () => void;
  }) => <button onClick={onUploadComplete}>finish upload for {taxYear}</button>,
}));

const mockFetch = jest.fn();
const reply = (body: unknown, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => body,
});
const lastBody = () => JSON.parse(mockFetch.mock.calls.at(-1)[1].body);

beforeEach(() => {
  mockPathname = "/tax";
  global.fetch = mockFetch;
});
afterEach(() => jest.useRealTimers());

const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function fillFigures() {
  type(/Income before tax/, "$95,000");
  type("Filing status", "single");
  type("State you live in", "CA");
}

const analysis = {
  taxYear: 2026,
  stateTaxTableYear: 2024,
  currentProjection: {
    taxableIncome: 78900,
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
      strategyName: "401(k)",
      recommendedAction: "Put $24,500 more into your 401(k)",
      potentialTaxSavings: 5390,
      deadline: "2026-12-31T00:00:00.000Z",
      steps: ["Ask payroll to raise your contribution"],
    },
  ],
  totalPotentialSavings: 5390,
  assetLocationScore: null as number | null,
};

describe("tax overview", () => {
  it("starts empty and asks for nothing until figures are entered", () => {
    render(<TaxOverviewPage />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByLabelText(/Income before tax/)).toHaveValue("");
    expect(mockFetch).not.toHaveBeenCalled();
    expect(screen.queryByText("Total tax")).not.toBeInTheDocument();
  });

  it("explains a missing figure instead of sending it", () => {
    render(<TaxOverviewPage />);
    fireEvent.click(screen.getByRole("button", { name: "Estimate my tax" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/income/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("sends what was typed and labels the result with it", async () => {
    mockFetch.mockResolvedValue(reply({ data: analysis }));
    render(<TaxOverviewPage />);
    fillFigures();
    type(/401\(k\)/, "1,000");
    type(/traditional IRA/, "500");
    type(/into an HSA/, "200");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Estimate my tax" }));

    expect(await screen.findByText("$23,838")).toBeInTheDocument();
    expect(mockFetch.mock.calls[0][0]).toBe("/api/tax/analyze");
    expect(lastBody()).toEqual({
      grossIncome: 95000,
      filingStatus: "single",
      stateOfResidence: "CA",
      ytd401kContribution: 1000,
      ytdIraContribution: 500,
      ytdHsaContribution: 200,
      hasHdhp: true,
      taxYear: new Date().getFullYear(),
    });
    expect(
      screen.getByText(
        /figures you entered: \$95,000 income, single, California/,
      ),
    ).toBeInTheDocument();
    // 5,890 + 1,378
    expect(screen.getByText("$7,268")).toBeInTheDocument();
    expect(screen.getByText(/2024 rates\)/)).toBeInTheDocument();
    expect(screen.getByText(/Deadline: December 31, 2026/)).toBeInTheDocument();
    expect(screen.queryByText(/Asset location/)).not.toBeInTheDocument();
  });

  it("shows an asset location score only when the server has one", async () => {
    mockFetch.mockResolvedValue(
      reply({
        data: { ...analysis, opportunities: [], assetLocationScore: 80 },
      }),
    );
    render(<TaxOverviewPage />);
    fillFigures();
    fireEvent.click(screen.getByRole("button", { name: "Estimate my tax" }));
    expect(await screen.findByText(/80 out of 100/)).toBeInTheDocument();
    expect(screen.getByText(/no unused contribution room/)).toBeInTheDocument();
  });

  it("shows the server's reason and retries with the same figures", async () => {
    mockFetch.mockResolvedValueOnce(
      reply({ error: "Invalid", message: "Over the limit" }, 400),
    );
    mockFetch.mockResolvedValueOnce(reply({ data: analysis }));
    render(<TaxOverviewPage />);
    fillFigures();
    fireEvent.click(screen.getByRole("button", { name: "Estimate my tax" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Over the limit",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("$23,838")).toBeInTheDocument();
    expect(lastBody().grossIncome).toBe(95000);
  });

  it("has a plain message when the server gives no reason", async () => {
    mockFetch.mockResolvedValueOnce(reply({ error: "Bad year" }, 400));
    mockFetch.mockResolvedValueOnce(reply({}, 500));
    render(<TaxOverviewPage />);
    fillFigures();
    fireEvent.click(screen.getByRole("button", { name: "Estimate my tax" }));
    expect(await screen.findByText("Bad year")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Something went wrong/)).toBeInTheDocument();
  });

  it("sends a signed-out reader to the real sign-in page", async () => {
    mockFetch.mockResolvedValue(reply({}, 401));
    render(<TaxOverviewPage />);
    fillFigures();
    fireEvent.click(screen.getByRole("button", { name: "Estimate my tax" }));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith("/auth/login?redirect=%2Ftax"),
    );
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
    mockFetch.mockResolvedValue(
      reply({
        data: {
          results: [
            result("As entered", 23838),
            result("What-if 1", 22738),
            result("Sell shares", 24838),
            result("Same", 23838),
          ],
          taxYear: 2026,
          stateTaxTableYear: 2024,
        },
      }),
    );
    render(<TaxScenariosPage />);
    fillFigures();
    type("Extra into a traditional 401(k)", "5,000");
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));

    const table = await screen.findByRole("region", {
      name: "Comparison table",
    });
    expect(mockFetch.mock.calls[0][0]).toBe("/api/tax/scenarios/compare");
    expect(lastBody().base.grossIncome).toBe(95000);
    expect(lastBody().scenarios).toEqual([
      { name: "As entered" },
      {
        name: "What-if 1",
        additional401k: 5000,
        additionalIra: 0,
        additionalHsa: 0,
        additionalCharitable: 0,
        capitalGainsRealized: 0,
        rothConversion: 0,
      },
    ]);
    const headings = within(table)
      .getAllByRole("columnheader")
      .map((heading) => heading.textContent);
    const firstRow = within(table).getAllByRole("row")[1];
    const values = Array.from(firstRow.children).map(
      (cellElement) => cellElement.textContent,
    );
    expect(Object.fromEntries(headings.map((h, i) => [h, values[i]]))).toEqual({
      "What-if": "As entered",
      "Total tax": "$23,838",
      "Compared with as entered": "Starting point",
      "Federal income tax": "$10,000",
      "State income tax (2024 rates)": "$4,000",
      "Share of income": "20.0%",
      "Income after tax": "$71,162",
    });
    expect(within(table).getByText("$1,100 less")).toBeInTheDocument();
    expect(within(table).getByText("$1,000 more")).toBeInTheDocument();
    expect(within(table).getByText("No change")).toBeInTheDocument();
  });

  it("adds, renames and removes what-ifs, and rejects bad amounts", () => {
    render(<TaxScenariosPage />);
    fillFigures();
    fireEvent.click(
      screen.getByRole("button", { name: "Add another what-if" }),
    );
    const second = screen.getByRole("group", { name: "What-if 2" });
    fireEvent.change(within(second).getByLabelText("Name"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/a name/);
    fireEvent.click(
      screen.getByRole("button", { name: "Remove this what-if" }),
    );
    type("Gifts to charity", "-5");
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/0 or more/);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe("tax payment dates", () => {
  const calendar = {
    year: 2026,
    profileMissing: true,
    deadlines: [
      { quarter: 1, date: "2026-04-15", incomePeriod: "January 1 to March 31" },
      {
        quarter: 4,
        date: "2027-01-15",
        incomePeriod: "September 1 to December 31",
      },
    ],
    events: [] as { id: string; date: string; description: string }[],
  };

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date("2026-12-27T12:00:00Z") });
    mockPathname = "/tax/calendar";
  });

  it("shows real dates and says why there is no amount", async () => {
    mockFetch.mockResolvedValue(reply({ data: calendar }));
    render(<TaxCalendarPage />);
    expect(await screen.findByText("January 15, 2027")).toBeInTheDocument();
    expect(mockFetch.mock.calls[0][0]).toBe("/api/tax/calendar?year=2026");
    expect(screen.getByText("Passed")).toBeInTheDocument();
    expect(screen.getByText("Next")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "estimate your tax" }),
    ).toHaveAttribute("href", "/tax");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("shows amounts when an income is on file, and changes year", async () => {
    mockFetch.mockResolvedValue(
      reply({
        data: {
          ...calendar,
          profileMissing: false,
          events: [
            { id: "q4", date: "2027-01-15", description: "About $2,000" },
          ],
        },
      }),
    );
    render(<TaxCalendarPage />);
    expect(await screen.findByText("About $2,000")).toBeInTheDocument();
    type("Tax year", "2027");
    await waitFor(() =>
      expect(mockFetch).toHaveBeenLastCalledWith(
        "/api/tax/calendar?year=2027",
        undefined,
      ),
    );
  });

  it("offers a retry when dates do not load", async () => {
    mockFetch.mockRejectedValueOnce(new Error("offline"));
    mockFetch.mockResolvedValueOnce(reply({ data: calendar }));
    render(<TaxCalendarPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("January 15, 2027")).toBeInTheDocument();
  });

  it("keeps last year first until its January payment has passed", () => {
    expect(currentPaymentYear(new Date(2027, 0, 10))).toBe(2026);
    expect(currentPaymentYear(new Date(2027, 0, 19))).toBe(2027);
    expect(currentPaymentYear(new Date(2027, 5, 1))).toBe(2027);
  });
});

describe("tax documents", () => {
  const w2 = {
    id: "doc-1",
    documentType: "w2",
    documentName: "employer.pdf",
    taxYear: 2026,
    isVerified: false,
    createdAt: "2026-02-01T00:00:00Z",
    extractedData: {
      fields: {
        employeeSSN: "SECRET-ID",
        wagesTipsOtherComp: 84320.5,
        taxYear: 2026,
      },
    },
  };
  beforeEach(() => {
    mockPathname = "/tax/documents";
  });

  it("says so when there are none", async () => {
    mockFetch.mockResolvedValue(reply({ documents: [] }));
    render(<TaxDocumentsPage />);
    expect(await screen.findByText(/^No documents for/)).toBeInTheDocument();
  });

  it("shows amounts but not ID numbers, and records a check", async () => {
    mockFetch.mockResolvedValue(reply({ success: true, documents: [w2] }));
    render(<TaxDocumentsPage />);
    expect(await screen.findByText("$84,320.50")).toBeInTheDocument();
    expect(screen.getByText("Wages Tips Other Comp")).toBeInTheDocument();
    expect(screen.queryByText(/SECRET-ID/)).not.toBeInTheDocument();
    expect(screen.queryByText("Tax Year")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Amounts are right/ }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(3));
    expect(mockFetch.mock.calls[1][0]).toBe("/api/tax/documents/doc-1/verify");
  });

  it("does not offer to confirm amounts it could not read", async () => {
    mockFetch.mockResolvedValue(
      reply({
        documents: [{ ...w2, documentType: "mystery", extractedData: null }],
      }),
    );
    render(<TaxDocumentsPage />);
    expect(await screen.findByText(/could not read any/)).toBeInTheDocument();
    expect(screen.getByText(/Type not recognized/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Amounts are right/ }),
    ).not.toBeInTheDocument();
  });

  it("keeps the document and says so when a delete fails", async () => {
    mockFetch.mockResolvedValueOnce(reply({ documents: [w2] }));
    mockFetch.mockResolvedValueOnce(reply({ error: "Failed to delete" }, 500));
    render(<TaxDocumentsPage />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete employer.pdf" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Failed to delete")).toBeInTheDocument();
    expect(mockFetch.mock.calls[1]).toEqual([
      "/api/tax/documents/doc-1",
      { method: "DELETE" },
    ]);
    expect(screen.getByText("employer.pdf")).toBeInTheDocument();
  });

  it("reloads the chosen year after an upload or a delete", async () => {
    mockFetch.mockResolvedValue(reply({ success: true, documents: [w2] }));
    render(<TaxDocumentsPage />);
    await screen.findByText("employer.pdf");
    const lastYear = new Date().getFullYear() - 1;
    type("Tax year", String(lastYear));
    await screen.findByText("employer.pdf");
    fireEvent.click(screen.getByRole("button", { name: "Upload a document" }));
    await act(async () => {
      fireEvent.click(screen.getByText(`finish upload for ${lastYear}`));
    });
    expect(mockFetch).toHaveBeenLastCalledWith(
      `/api/tax/documents?year=${lastYear}`,
      undefined,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete employer.pdf" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(5));
  });
});
