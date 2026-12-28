import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import StudentLoansPage from "../page";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("@/components/student-loans/PortfolioAnalysis", () => ({
  __esModule: true,
  default: ({ stats }: { stats: { total_debt: number } }) => (
    <p>Total {stats.total_debt}</p>
  ),
}));
jest.mock("@/components/student-loans/LoanList", () => ({
  __esModule: true,
  default: (p: { onCreateDispute: (id: string) => void }) => (
    <button type="button" onClick={() => p.onCreateDispute("L1")}>dispute</button>
  ),
}));

const LOANS = "http://localhost/api/student-loans";
const serve = (body: Record<string, unknown>) =>
  server.use(rest.get(LOANS, (_req, res, ctx) => res(ctx.json(body))));

describe("Student loans", () => {
  it("shows one empty state and no form that could not save", async () => {
    serve({ loans: [] });
    render(<StudentLoansPage />);

    expect(await screen.findByText("No loans tracked yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add loan/i })).toBeNull();
    expect(
      screen.getByRole("link", { name: "Open the student loan guide" }),
    ).toHaveAttribute("href", "/student-loan-agent");
  });

  it("shows the loans and summary the route returns", async () => {
    serve({ loans: [{ loan_id: "L1" }], analysis: { total_debt: 4200 } });
    render(<StudentLoansPage />);

    expect(await screen.findByText("Total 4200")).toBeInTheDocument();
    expect(screen.getByText("1 loan tracked")).toBeInTheDocument();
    fireEvent.click(screen.getByText("dispute"));
    expect(push.mock.calls).toEqual([["/disputes/student-loans?loan=L1"]]);
  });

  it("does not report an empty list when the read fails", async () => {
    server.use(rest.get(LOANS, (_req, res, ctx) => res(ctx.status(500))));
    render(<StudentLoansPage />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("No loans tracked yet")).toBeNull();

    serve({});
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No loans tracked yet")).toBeInTheDocument();
  });
});
