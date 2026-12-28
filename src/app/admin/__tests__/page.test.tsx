/** Admin home: real totals, real service checks, and each part fails alone. */
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import AdminDashboardPage from "../page";

const API = "http://localhost/api/admin";
const METRICS = {
  metrics: {
    totalUsers: 1240,
    newUsers: 12,
    totalDisputes: 9,
    successfulDisputes: 4,
    activeSubscriptions: 31,
    mrr: 929.69,
  },
};
const AUDIT = {
  logs: [
    {
      id: "a1",
      action: "login.failed",
      created_at: "2026-12-28T15:00:00.000Z",
      profiles: { email: "sam@example.test" },
    },
    { id: "a2", action: null, created_at: "2026-12-28T14:00:00.000Z", profiles: null },
  ],
};
const HEALTH = {
  status: "down",
  checkedAt: "2026-12-28T15:00:00.000Z",
  services: [
    { service: "Supabase", status: "healthy" },
    { service: "Stripe", status: "down" },
    { service: "Plaid", status: "unknown" },
  ],
};

const serve = (path: string, body: Record<string, unknown>) =>
  server.use(rest.get(`${API}/${path}`, (_q, res, ctx) => res(ctx.json(body))));
const fail = (path: string) =>
  server.use(rest.get(`${API}/${path}`, (_q, res, ctx) => res(ctx.status(500))));

beforeEach(() => {
  serve("metrics", METRICS);
  serve("audit", AUDIT);
  serve("health", HEALTH);
});

describe("Admin home", () => {
  it("shows the totals without calling list price revenue or inventing a trend", async () => {
    render(<AdminDashboardPage />);
    expect(await screen.findByText("1,240")).toBeInTheDocument();
    expect(screen.getByText("12 joined in the last 30 days")).toBeInTheDocument();
    expect(screen.getByText("$929.69")).toBeInTheDocument();
    expect(screen.getByText("Not money received")).toBeInTheDocument();
    expect(screen.getByText("4 resolved")).toBeInTheDocument();
    expect(screen.queryByText(/from last month|success rate/i)).toBeNull();
  });

  it("shows each service as the health check found it, with no uptime", async () => {
    render(<AdminDashboardPage />);
    expect(await screen.findByText("Stripe")).toBeInTheDocument();
    for (const state of ["healthy", "down", "unknown"])
      expect(screen.getByText(state)).toBeInTheDocument();
    expect(screen.queryByText(/uptime|operational/i)).toBeNull();
  });

  it("lists recent audit events and admits what a row does not say", async () => {
    render(<AdminDashboardPage />);
    expect(await screen.findByText("login.failed")).toBeInTheDocument();
    expect(screen.getByText(/sam@example\.test/)).toBeInTheDocument();
    expect(screen.getByText("Action not recorded")).toBeInTheDocument();
    expect(screen.getByText(/No user recorded/)).toBeInTheDocument();
  });

  it("says so when nothing has happened", async () => {
    serve("audit", { logs: [] });
    render(<AdminDashboardPage />);
    expect(
      await screen.findByText("No events have been recorded."),
    ).toBeInTheDocument();
  });

  it.each([
    ["metrics", "We could not load the totals.", "1,240"],
    ["audit", "We could not load recent activity.", "login.failed"],
    ["health", "We could not check the services.", "Stripe"],
  ])("keeps the rest when %s fails, and tries it again", async (path, message, recovered) => {
    fail(path);
    render(<AdminDashboardPage />);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    server.resetHandlers();
    serve("metrics", METRICS);
    serve("audit", AUDIT);
    serve("health", HEALTH);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(recovered)).toBeInTheDocument();
  });

  it("asks for everything again on refresh", async () => {
    render(<AdminDashboardPage />);
    await screen.findByText("1,240");
    serve("metrics", { metrics: { ...METRICS.metrics, totalUsers: 1241 } });
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("1,241")).toBeInTheDocument();
  });
});
