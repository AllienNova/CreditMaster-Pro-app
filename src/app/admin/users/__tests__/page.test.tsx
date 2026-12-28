/** Admin users: the plan each person is on, and filters that can match. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import AdminUsersPage from "../page";

const URL = "http://localhost/api/admin/users";
const PAYING = {
  id: "u1",
  full_name: "Sam Rivera",
  email: "sam@example.test",
  subscription_tier: "family-duo",
  subscription_status: "past_due",
  created_at: "2026-12-01T00:30:00.000Z",
};
const NEW = {
  id: "u2",
  full_name: null,
  email: null,
  subscription_tier: null,
  subscription_status: null,
  created_at: "2026-12-02T00:00:00.000Z",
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
  serve({ users: [PAYING, NEW], total: 41, totalPages: 3 });
});

describe("Admin users", () => {
  it("shows the real plan and billing state, not Free for everyone", async () => {
    render(<AdminUsersPage />);
    expect(await screen.findByText("Sam Rivera")).toBeInTheDocument();
    expect(screen.getByText("family duo")).toBeInTheDocument();
    expect(screen.getByText("past due")).toBeInTheDocument();
    expect(screen.getByText("No subscription")).toBeInTheDocument();
    expect(screen.getByText("None recorded")).toBeInTheDocument();
    expect(screen.getByText("Dec 1, 2026")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View sam@example.test" }),
    ).toHaveAttribute("href", "/admin/users/u1");
    expect(screen.queryByRole("button", { name: /add user/i })).toBeNull();
  });

  it("sends each filter and returns to the first page", async () => {
    render(<AdminUsersPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    await waitFor(() => expect(last().get("page")).toBe("2"));
    fireEvent.change(screen.getByLabelText("Plan"), {
      target: { value: "family-plus" },
    });
    await waitFor(() => expect(last().get("plan")).toBe("family-plus"));
    expect(last().get("page")).toBe("1");
    fireEvent.change(screen.getByLabelText("Billing"), {
      target: { value: "past_due" },
    });
    await waitFor(() => expect(last().get("status")).toBe("past_due"));
  });

  it("asks once for a finished search, not once per letter", async () => {
    render(<AdminUsersPage />);
    await screen.findByText("Sam Rivera");
    const before = asked.length;
    const box = screen.getByLabelText("Name or email");
    fireEvent.change(box, { target: { value: "s" } });
    fireEvent.change(box, { target: { value: "sam " } });
    await waitFor(() => expect(last().get("search")).toBe("sam"));
    expect(asked.length - before).toBe(1);
  });

  it("ignores a slow answer to an earlier filter", async () => {
    server.use(
      rest.get(URL, (req, res, ctx) =>
        req.url.searchParams.get("plan") === "pro"
          ? res(ctx.json({ users: [], total: 0, totalPages: 0 }))
          : res(
              ctx.delay(150),
              ctx.json({ users: [PAYING], total: 1, totalPages: 1 }),
            ),
      ),
    );
    render(<AdminUsersPage />);
    fireEvent.change(screen.getByLabelText("Plan"), {
      target: { value: "pro" },
    });
    expect(await screen.findByText("No users match.")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(screen.queryByText("Sam Rivera")).toBeNull();
  });

  it("keeps the filters on screen when loading fails, and retries", async () => {
    server.use(rest.get(URL, (_q, res, ctx) => res(ctx.status(500))));
    render(<AdminUsersPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load the users.",
    );
    expect(screen.getByLabelText("Name or email")).toBeInTheDocument();
    serve({ users: [PAYING], total: 1, totalPages: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("1 user")).toBeInTheDocument();
  });
});
