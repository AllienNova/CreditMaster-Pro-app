/** Audit trail: the server applies every filter, and gaps are shown as gaps. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import AdminAuditPage from "../page";

const URL = "http://localhost/api/admin/audit";
const EVENT = {
  id: "a1",
  action: "login.failed",
  ip_address: "192.0.2.4",
  message: "Too many attempts",
  severity: "critical",
  created_at: "2026-12-28T15:00:00.000Z",
  profiles: { full_name: "Sam", email: "sam@example.test" },
};
const BARE = {
  id: "a2",
  action: null,
  ip_address: null,
  message: null,
  severity: null,
  created_at: "2026-12-27T15:00:00.000Z",
  profiles: null,
};

let asked: URLSearchParams[];
const serve = (body: Record<string, unknown>) =>
  server.use(
    rest.get(URL, (req, res, ctx) => {
      asked.push(req.url.searchParams);
      return res(ctx.json(body));
    }),
  );
const last = () => asked[asked.length - 1];

beforeEach(() => {
  asked = [];
  serve({ logs: [EVENT, BARE], total: 120, totalPages: 3 });
});

describe("Admin audit trail", () => {
  it("shows what each row recorded and gives no severity to a row without one", async () => {
    render(<AdminAuditPage />);
    expect(await screen.findByText("Too many attempts")).toBeInTheDocument();
    const [, full, bare] = screen.getAllByRole("row");
    for (const text of ["login.failed", "sam@example.test", "192.0.2.4", "critical", "Dec 28, 2026"])
      expect(full).toHaveTextContent(text);
    expect(bare).toHaveTextContent("Not recorded");
    expect(bare).toHaveTextContent("No user recorded");
    expect(bare).not.toHaveTextContent(/low|critical/);
    expect(screen.getByText("120 events")).toBeInTheDocument();
  });

  it("filters on the server, whole days at a time, from the first page", async () => {
    render(<AdminAuditPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    await waitFor(() => expect(last().get("page")).toBe("2"));
    const pick = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    pick("Severity", "critical");
    pick("Action", "login.failed");
    pick("From", "2026-12-01");
    pick("To", "2026-12-28");
    await waitFor(() =>
      expect(Object.fromEntries(last())).toEqual({
        page: "1",
        limit: "50",
        severity: "critical",
        action: "login.failed",
        startDate: "2026-12-01T00:00:00.000Z",
        endDate: "2026-12-28T23:59:59.999Z",
      }),
    );
  });

  it("tells no match from an empty trail", async () => {
    serve({ logs: [], total: 0, totalPages: 0 });
    render(<AdminAuditPage />);
    expect(
      await screen.findByText("No events have been recorded."),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Severity"), {
      target: { value: "low" },
    });
    expect(await screen.findByText("No events match.")).toBeInTheDocument();
  });

  it("does not pass a failure off as an empty trail", async () => {
    server.use(rest.get(URL, (_q, res, ctx) => res(ctx.status(500))));
    render(<AdminAuditPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load the audit trail.",
    );
    serve({ logs: [EVENT], total: 1, totalPages: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("1 event")).toBeInTheDocument();
  });
});
