/**
 * The monitoring screen shows recorded scores and alerts, or says there are
 * none. It once showed 678, 665 and 672 to every reader.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import DashboardMonitoringPage from "@/app/dashboard/monitoring/page";
import CreditMonitoringDashboard from "../CreditMonitoringDashboard";
import MonitoringSettings from "../MonitoringSettings";

let mockAuth: { user: { id: string } | null; loading: boolean };
jest.mock("@/hooks/useAuth", () => ({ useAuth: () => mockAuth }));
jest.mock("../AICreditInsights", () => ({
  __esModule: true,
  default: () => null,
}));

const BASE = "http://localhost/api/credit-monitoring";
const DAY_MS = 86_400_000;
const daysAgo = (days: number) =>
  new Date(Date.now() - days * DAY_MS).toISOString();

const EMPTY = {
  currentScores: {},
  averageScore: 0,
  scoreChange30Days: 0,
  scoreChange90Days: 0,
  history: [],
  alerts: [],
  recentChanges: [],
};

const alert = (over: Record<string, unknown> = {}) => ({
  id: "al-1",
  title: "New inquiry",
  message: "A lender looked at your report.",
  bureau: "equifax",
  severity: "low",
  read: false,
  createdAt: "2026-12-01T12:00:00Z",
  ...over,
});

const serve = (over: Record<string, unknown> = {}) =>
  server.use(
    rest.get(BASE, (_req, res, ctx) =>
      res(ctx.json({ data: { ...EMPTY, ...over } })),
    ),
  );

beforeEach(() => {
  mockAuth = { user: { id: "u-1" }, loading: false };
});

describe("Credit monitoring", () => {
  it("asks a signed-out reader to sign in", () => {
    mockAuth = { user: null, loading: false };
    render(<CreditMonitoringDashboard />);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/auth/login",
    );
  });

  it("shows no number when no score is on file", async () => {
    serve();
    render(<DashboardMonitoringPage />);

    expect(await screen.findByText("No credit scores yet")).toBeInTheDocument();
    expect(screen.getByText("You have no credit alerts.")).toBeInTheDocument();
    expect(screen.queryByText(/678|665|672/)).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("shows recorded scores and leaves a missing bureau blank", async () => {
    serve({
      currentScores: { experian: 745, equifax: 810 },
      averageScore: 777,
      scoreChange30Days: 5,
      scoreChange90Days: -3,
      history: [
        { bureau: "experian", scores: [{ date: daysAgo(40), score: 740 }, { date: daysAgo(5), score: 745 }] },
        { bureau: "equifax", scores: [{ date: daysAgo(5), score: 810 }] },
      ],
      recentChanges: [
        { type: "New account", description: "A card was added.", bureau: "experian", date: daysAgo(3) },
      ],
    });
    render(<CreditMonitoringDashboard />);

    expect(await screen.findByText("745")).toBeInTheDocument();
    expect(screen.getByText(/^Very good/)).toBeInTheDocument();
    expect(screen.getByText(/^Excellent/)).toBeInTheDocument();
    expect(screen.getByText("No score on file")).toBeInTheDocument();
    expect(
      screen.getByText("Last 30 days: up 5. Last 90 days: down 3."),
    ).toBeInTheDocument();
    expect(screen.getByText("A card was added.")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "experian: 740 to 745. equifax: 810 to 810" }),
    ).toBeInTheDocument();
  });

  it("filters the chart by bureau and period", async () => {
    serve({
      currentScores: { experian: 600 },
      history: [
        { bureau: "experian", scores: [{ date: daysAgo(60), score: 600 }] },
      ],
    });
    const { container } = render(<CreditMonitoringDashboard />);
    const toggle = await screen.findByRole("button", { name: "Experian" });
    expect(container.querySelectorAll("circle")).toHaveLength(1);

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(container.querySelectorAll("circle")).toHaveLength(0);
    fireEvent.click(toggle);
    expect(container.querySelectorAll("circle")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Last 30 days" }));
    expect(screen.getByText("No scores in this period.")).toBeInTheDocument();
  });

  it("shows an error, not a sample score, and retries", async () => {
    server.use(rest.get(BASE, (_req, res, ctx) => res(ctx.status(500))));
    render(<CreditMonitoringDashboard />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load your credit scores.",
    );

    serve();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No credit scores yet")).toBeInTheDocument();
  });

  it("marks one alert or all alerts as read", async () => {
    const bodies: unknown[] = [];
    serve({ alerts: [alert(), alert({ id: "al-2", title: "Old", read: true })] });
    server.use(
      rest.patch(`${BASE}/alerts`, async (req, res, ctx) => {
        bodies.push(await req.json());
        return res(ctx.json({ success: true }));
      }),
    );
    render(<CreditMonitoringDashboard />);

    expect(await screen.findByText("1 unread")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: 'Mark "New inquiry" as read' }),
    );
    await waitFor(() => expect(bodies).toEqual([{ alertId: "al-1" }]));
    const markAll = screen.getByRole("button", { name: "Mark all as read" });
    await waitFor(() => expect(markAll).toBeEnabled());
    fireEvent.click(markAll);
    await waitFor(() => expect(bodies[1]).toEqual({ markAllAsRead: true }));
  });

  it("says when an alert could not be updated", async () => {
    serve({ alerts: [alert()] });
    server.use(
      rest.patch(`${BASE}/alerts`, (_req, res, ctx) => res(ctx.status(500))),
    );
    render(<CreditMonitoringDashboard />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Mark all as read" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not update your alerts.",
    );
  });
});

describe("Monitoring settings", () => {
  const SETTINGS = {
    userId: "u-1",
    experianEnabled: true,
    equifaxEnabled: false,
    transunionEnabled: false,
    alertPreferences: {
      scoreChanges: true,
      newAccounts: false,
      inquiries: false,
      addressChanges: false,
      fraudAlerts: false,
      emailNotifications: false,
      smsNotifications: false,
    },
    scoreChangeThreshold: 5,
  };
  const serveSettings = () =>
    server.use(
      rest.get(`${BASE}/settings`, (_req, res, ctx) =>
        res(ctx.json({ data: SETTINGS })),
      ),
    );

  it("opens from the dashboard as a named dialog and saves what changed", async () => {
    let saved: unknown;
    serve();
    serveSettings();
    server.use(
      rest.put(`${BASE}/settings`, async (req, res, ctx) => {
        saved = await req.json();
        return res(ctx.json({ success: true }));
      }),
    );
    render(<CreditMonitoringDashboard />);
    fireEvent.click(await screen.findByRole("button", { name: "Alert settings" }));

    expect(
      await screen.findByRole("dialog", { name: "Monitoring settings" }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Equifax/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save Settings" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(saved).toEqual({
      ...SETTINGS,
      equifaxEnabled: true,
      scoreChangeThreshold: 12,
    });
  });

  it("keeps the dialog open and says so when saving fails", async () => {
    serveSettings();
    server.use(
      rest.put(`${BASE}/settings`, (_req, res, ctx) => res(ctx.status(500))),
    );
    const onSave = jest.fn();
    render(<MonitoringSettings onClose={jest.fn()} onSave={onSave} />);
    fireEvent.click(await screen.findByRole("button", { name: "Save Settings" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to save settings",
    );
    expect(onSave).not.toHaveBeenCalled();
  });

  it("can be closed when the settings cannot be read", async () => {
    server.use(
      rest.get(`${BASE}/settings`, (_req, res, ctx) => res(ctx.status(500))),
    );
    const onClose = jest.fn();
    render(<MonitoringSettings onClose={onClose} onSave={jest.fn()} />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });
});
