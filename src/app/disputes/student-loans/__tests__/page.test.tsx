import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import StudentLoanDisputesPage from "../page";

let mockQuery = "";
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
}));

const LOANS = "http://localhost/api/student-loans";
const DRAFT = "http://localhost/api/disputes/generate-student-loan";

const loan = (id: string, servicer: string) => ({
  loan_id: id,
  loan_type: "direct",
  servicer_name: servicer,
  current_balance: "5000",
  interest_rate: "4.5",
  loan_status: "current",
});

const serveLoans = (loans?: unknown[]) =>
  server.use(rest.get(LOANS, (_req, res, ctx) => res(ctx.json({ loans }))));

const DISPUTE = {
  letter_content: "Dear servicer, [your name]",
  target: "Servicer B",
  recommended_actions: ["Keep a copy"],
};

async function chooseError() {
  fireEvent.change(await screen.findByLabelText("Error"), {
    target: { value: "Incorrect balance" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Write the letter" }));
}

describe("Student loan disputes", () => {
  beforeEach(() => {
    mockQuery = "";
  });

  it("explains that a letter needs a tracked loan", async () => {
    serveLoans();
    render(<StudentLoanDisputesPage />);
    expect(await screen.findByText("No loans to dispute yet")).toBeInTheDocument();
  });

  it("drafts a letter for the linked loan from its recorded details", async () => {
    mockQuery = "loan=L2";
    let sent: unknown;
    serveLoans([loan("L1", "Servicer A"), loan("L2", "Servicer B")]);
    server.use(
      rest.post(DRAFT, async (req, res, ctx) => {
        sent = await req.json();
        return res(ctx.json({ dispute: DISPUTE }));
      }),
    );
    const writeText = jest.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<StudentLoanDisputesPage />);

    expect(await screen.findByLabelText("Loan")).toHaveValue("L2");
    expect(
      screen.getByRole("button", { name: "Write the letter" }),
    ).toBeDisabled();
    await chooseError();

    expect(await screen.findByRole("region", { name: "Draft letter" })).toHaveTextContent(
      DISPUTE.letter_content,
    );
    expect(sent).toEqual({
      loan: {
        id: "L2",
        servicer: "Servicer B",
        loanType: "direct",
        balance: 5000,
        interestRate: 4.5,
        status: "current",
      },
      error_type: "Incorrect balance",
    });
    expect(screen.getByText(/Nothing has been sent/)).toBeInTheDocument();
    expect(screen.getByText("Keep a copy")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Copy letter" }));
    expect(await screen.findByText("Letter copied.")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(DISPUTE.letter_content);

    writeText.mockReturnValueOnce(Promise.reject(new Error("denied")));
    fireEvent.click(screen.getByRole("button", { name: "Copy letter" }));
    expect(await screen.findByText(/Could not copy/)).toBeInTheDocument();

    URL.createObjectURL = jest.fn(() => "blob:letter");
    URL.revokeObjectURL = jest.fn();
    const click = jest
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole("button", { name: "Download as text" }));
    expect(click).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:letter");
    click.mockRestore();

    // A letter for one loan must not stay on screen for another.
    fireEvent.change(screen.getByLabelText("Loan"), { target: { value: "L1" } });
    expect(screen.queryByRole("region", { name: "Draft letter" })).toBeNull();
  });

  it("offers a retry when the letter cannot be written", async () => {
    serveLoans([loan("L1", "Servicer A")]);
    server.use(rest.post(DRAFT, (_req, res, ctx) => res(ctx.json({}))));
    render(<StudentLoanDisputesPage />);
    await chooseError();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not write the letter.",
    );

    server.use(rest.post(DRAFT, (_req, res, ctx) => res(ctx.json({ dispute: DISPUTE }))));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "Draft letter" })).toBeInTheDocument(),
    );
  });

  it("offers a retry when the loans cannot be read", async () => {
    server.use(rest.get(LOANS, (_req, res, ctx) => res(ctx.status(500))));
    render(<StudentLoanDisputesPage />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    serveLoans([]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No loans to dispute yet")).toBeInTheDocument();
  });
});
