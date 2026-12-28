/**
 * Credit analytics page: it shows what /api/user/analytics returned, and
 * nothing else.
 *
 * When the request failed, the page used to fill itself with a score history
 * (620 to 678), twelve disputes at a 75% success rate and positive/negative
 * factor judgements that belonged to no one, presented as the user's own.
 * Its "+N points gained" compared month averages across whichever bureaus
 * reported, and printed "+-8" for a fall; its "AI Recommendations" were the
 * route's static tips.
 *
 * Network is mocked with MSW handlers, never global.fetch.
 */

import { Profiler } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import UserAnalyticsPage from "../page";

const ANALYTICS = "http://localhost/api/user/analytics";

const ANSWER = {
  creditHistory: [
    { date: "Aug", score: 702 },
    { date: "Sep", score: 694 },
  ],
  disputeStats: { total: 3, resolved: 1, pending: 2, successRate: 33 },
  scoreFactors: [{ factor: "Payment History", impact: 35, status: "neutral" }],
  recommendations: [
    "Pay down credit card balances to reduce utilization below 30%",
  ],
  timeRange: "6m",
};

function answer(body: Record<string, unknown>, status = 200) {
  server.use(
    rest.get(ANALYTICS, (_req, res, ctx) =>
      res(ctx.status(status), ctx.json(body)),
    ),
  );
}

describe("Credit analytics page", () => {
  it("shows the history and dispute figures the route returns", async () => {
    answer(ANSWER);

    render(<UserAnalyticsPage />);

    expect(await screen.findByText("702")).toBeInTheDocument();
    expect(screen.getByText("694")).toBeInTheDocument();
    expect(screen.getByText("33%")).toBeInTheDocument();
    expect(
      screen.getByText("Average of the bureau scores recorded each month"),
    ).toBeInTheDocument();
  });

  it("does not claim a change in points between months", async () => {
    answer(ANSWER);

    render(<UserAnalyticsPage />);

    await screen.findByText("702");
    expect(screen.queryByText(/points gained/)).not.toBeInTheDocument();
  });

  it("calls the route's tips what they are", async () => {
    answer(ANSWER);

    render(<UserAnalyticsPage />);

    expect(await screen.findByText("Credit-building tips")).toBeInTheDocument();
    expect(screen.queryByText("AI Recommendations")).not.toBeInTheDocument();
  });

  it("says, as a status, when no score was recorded in the period", async () => {
    answer({ ...ANSWER, creditHistory: [] });

    render(<UserAnalyticsPage />);

    // The loading skeleton is a status too, so wait for the message itself.
    const message = await screen.findByText(
      "No credit scores were recorded in this period.",
    );
    expect(message.closest('[role="status"]')).not.toBeNull();
  });

  it.each([
    ["an empty object", {}],
    ["a score without a number", { ...ANSWER, creditHistory: [{ date: "Aug" }] }],
    ["no dispute figures", { ...ANSWER, disputeStats: undefined }],
  ])("shows the error, not a crash or a blank page, for %s", async (_what, body) => {
    answer(body);

    render(<UserAnalyticsPage />);

    expect(
      await screen.findByText("We couldn't load your credit analytics."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Credit Score Progress")).not.toBeInTheDocument();
  });

  // A range picked while another is loading replaces it. The replaced request
  // must neither end the wait for the new one nor land its answer after it.
  it("shows the range picked last, however and whenever the replaced request ends", async () => {
    const release: Array<() => void> = [];
    server.use(
      rest.get(ANALYTICS, async (req, res, ctx) => {
        const range = req.url.searchParams.get("range");
        const score = range === "6m" ? 650 : 720;
        await new Promise<void>((answer) => release.push(answer));
        return res(ctx.json({ ...ANSWER, timeRange: range, creditHistory: [{ date: "Mar", score }] }));
      }),
    );
    const user = userEvent.setup();

    render(<UserAnalyticsPage />);
    await waitFor(() => expect(release).toHaveLength(1));
    await user.selectOptions(screen.getByRole("combobox"), "1y");
    await waitFor(() => expect(release).toHaveLength(2));
    await new Promise((settled) => setTimeout(settled, 50));
    expect(screen.getByRole("region", { name: "Credit analytics results" })).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    release[1]();
    expect(await screen.findByText("720")).toBeInTheDocument();
    release[0]();
    await new Promise((settled) => setTimeout(settled, 50));

    expect(screen.getByText("720")).toBeInTheDocument();
    expect(screen.queryByText("650")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Credit analytics results" })).toHaveAttribute("aria-busy", "false");
  });

  it("does not show one range's figures while another range loads", async () => {
    let release: () => void = () => undefined;
    server.use(
      rest.get(ANALYTICS, async (req, res, ctx) => {
        if (req.url.searchParams.get("range") !== "1y") return res(ctx.json(ANSWER));
        await new Promise<void>((answer) => {
          release = answer;
        });
        return res(ctx.json({ ...ANSWER, timeRange: "1y", creditHistory: [{ date: "Mar", score: 720 }] }));
      }),
    );
    const user = userEvent.setup();
    render(<UserAnalyticsPage />);
    await screen.findByText("702");

    await user.selectOptions(screen.getByRole("combobox"), "1y");

    await waitFor(() => expect(screen.queryByText("702")).not.toBeInTheDocument());
    expect(screen.getByRole("region", { name: "Credit analytics results" })).toHaveAttribute("aria-busy", "true");
    release();
    expect(await screen.findByText("720")).toBeInTheDocument();
  });

  // The select's change and the effect that reacts to it are separate
  // steps: the commit between them must already be loading. Profiler's
  // onRender runs on each commit, before anything is painted.
  it("draws no figures of the last range in the commit that changes it", async () => {
    let release: () => void = () => undefined;
    server.use(
      rest.get(ANALYTICS, async (req, res, ctx) => {
        if (req.url.searchParams.get("range") !== "1y") return res(ctx.json(ANSWER));
        await new Promise<void>((answer) => {
          release = answer;
        });
        return res(ctx.json({ ...ANSWER, timeRange: "1y" }));
      }),
    );
    const commits: { range: string; stale: boolean }[] = [];
    const record = () =>
      commits.push({
        range: (screen.getByRole("combobox") as HTMLSelectElement).value,
        stale: screen.queryByText("702") !== null,
      });
    const user = userEvent.setup();
    render(
      <Profiler id="analytics" onRender={record}>
        <UserAnalyticsPage />
      </Profiler>,
    );
    await screen.findByText("702");
    commits.length = 0;

    await user.selectOptions(screen.getByRole("combobox"), "1y");

    const underNewRange = commits.filter((c) => c.range === "1y");
    expect(underNewRange.length).toBeGreaterThan(0);
    expect(underNewRange.some((c) => c.stale)).toBe(false);
    release();
    expect(await screen.findByText("702")).toBeInTheDocument();
  });

  it.each([
    ["another range's", { ...ANSWER, timeRange: "1y" }],
    ["unnamed", { ...ANSWER, timeRange: undefined }],
  ])("does not show %s figures as this range's", async (_which, body) => {
    answer(body);

    render(<UserAnalyticsPage />);

    expect(
      await screen.findByText("We couldn't load your credit analytics."),
    ).toBeInTheDocument();
    expect(screen.queryByText("702")).not.toBeInTheDocument();
  });

  it("treats a failed status as a failure even when its body reads as figures", async () => {
    answer(ANSWER, 500);

    render(<UserAnalyticsPage />);

    expect(
      await screen.findByText("We couldn't load your credit analytics."),
    ).toBeInTheDocument();
    expect(screen.queryByText("702")).not.toBeInTheDocument();
  });

  it("shows an error, and no figures it did not receive, when the request fails", async () => {
    answer({ error: "Internal server error" }, 500);

    render(<UserAnalyticsPage />);

    expect(
      await screen.findByText("We couldn't load your credit analytics."),
    ).toBeInTheDocument();
    for (const invented of ["620", "678", "12", "75%", "Total Disputes"]) {
      expect(screen.queryByText(invented)).not.toBeInTheDocument();
    }
  });

  it("shows an error when the network fails", async () => {
    server.use(rest.get(ANALYTICS, (_req, res) => res.networkError("offline")));

    render(<UserAnalyticsPage />);

    expect(
      await screen.findByText("We couldn't load your credit analytics."),
    ).toBeInTheDocument();
  });

  it("loads the figures on retry", async () => {
    answer({ error: "Internal server error" }, 500);
    const user = userEvent.setup();
    render(<UserAnalyticsPage />);
    await screen.findByText("We couldn't load your credit analytics.");

    answer(ANSWER);
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("702")).toBeInTheDocument();
    expect(
      screen.queryByText("We couldn't load your credit analytics."),
    ).not.toBeInTheDocument();
  });

  it("shows the retry loading, not the failure it replaces", async () => {
    answer({ error: "Internal server error" }, 500);
    const user = userEvent.setup();
    render(<UserAnalyticsPage />);
    await screen.findByText("We couldn't load your credit analytics.");
    let release: () => void = () => undefined;
    server.use(
      rest.get(ANALYTICS, async (_req, res, ctx) => {
        await new Promise<void>((answer) => {
          release = answer;
        });
        return res(ctx.json(ANSWER));
      }),
    );

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByRole("region", { name: "Credit analytics results" })).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    release();
    expect(await screen.findByText("702")).toBeInTheDocument();
  });
});
