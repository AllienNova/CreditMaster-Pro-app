/** Admin disputes: the real columns, and filters using the stored values. */
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import AdminDisputesPage from "../page";

const URL = "http://localhost/api/admin/disputes";
const row = (over: Record<string, unknown>) => ({
  id: "d1",
  user_id: "u1",
  user_email: "sam@example.test",
  bureau: "experian",
  status: "under_review",
  item_type: "late_payment",
  created_at: "2026-12-01T00:30:00.000Z",
  ...over,
});
const serve = (body: Record<string, unknown>) =>
  server.use(rest.get(URL, (_q, res, ctx) => res(ctx.json(body))));

const TWO = {
  disputes: [
    row({}),
    row({ id: "d2", user_id: "u2", user_email: "kit@example.test", bureau: null, status: "draft", item_type: null }),
  ],
  total: 2,
};

describe("Admin disputes", () => {
  it("fills every column and links to the member", async () => {
    serve(TWO);
    render(<AdminDisputesPage />);
    expect(
      await screen.findByRole("link", { name: "sam@example.test" }),
    ).toHaveAttribute("href", "/admin/users/u1");
    const [, first, second] = screen.getAllByRole("row");
    for (const text of ["late payment", "Experian", "under review", "Dec 1, 2026"])
      expect(first).toHaveTextContent(text);
    expect(second).toHaveTextContent("Not recorded");
    expect(screen.getByText("Awaiting a bureau reply").parentElement).toHaveTextContent("1");
    expect(screen.queryByRole("button", { name: /export|view/i })).toBeNull();
  });

  it("filters by status and bureau", async () => {
    serve(TWO);
    render(<AdminDisputesPage />);
    fireEvent.change(await screen.findByLabelText("Status"), {
      target: { value: "draft" },
    });
    expect(screen.queryByText("sam@example.test")).toBeNull();
    expect(screen.getByText("kit@example.test")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Bureau"), {
      target: { value: "equifax" },
    });
    expect(screen.getByText("No disputes match.")).toBeInTheDocument();
  });

  it("says when the list is shorter than the total", async () => {
    serve({ ...TWO, total: 1500 });
    render(<AdminDisputesPage />);
    expect(await screen.findByText("1,500")).toBeInTheDocument();
    expect(screen.getByText("The newest 2 are listed")).toBeInTheDocument();
  });

  it("tells a failure from an empty list", async () => {
    server.use(rest.get(URL, (_q, res, ctx) => res(ctx.status(500))));
    render(<AdminDisputesPage />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    serve({ disputes: [], total: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText("No disputes have been created."),
    ).toBeInTheDocument();
  });
});
