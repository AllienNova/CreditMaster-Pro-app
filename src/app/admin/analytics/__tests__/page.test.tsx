/** Admin analytics: real counts, or a plain statement that there are none. */
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import AdminAnalyticsPage from "../page";

const URL = "http://localhost/api/admin/analytics";
const REPORT = {
  userGrowth: [
    { date: "Dec 1", count: 3 },
    { date: "Dec 8", count: 12 },
  ],
  revenueByMonth: [{ month: "Dec", revenue: 1299 }],
  disputesByStatus: [{ status: "in_progress", count: 7 }],
  subscriptionsByTier: [{ tier: "family-duo", count: 4 }],
  topFeatures: [{ feature: "Dispute Letters", usage: 9 }],
};

const serve = (body: Record<string, unknown>) =>
  server.use(rest.get(URL, (_req, res, ctx) => res(ctx.json(body))));

describe("Admin analytics", () => {
  it("shows the counts the API returned and no sample AI figures", async () => {
    serve(REPORT);
    render(<AdminAnalyticsPage />);
    expect(await screen.findByText("$1,299")).toBeInTheDocument();
    for (const text of ["12", "in progress", "family duo", "Dispute Letters"])
      expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByText(/Not money received/)).toBeInTheDocument();
    expect(screen.getByText(/Not recorded yet/)).toBeInTheDocument();
    expect(screen.queryByText("GPT-4o")).not.toBeInTheDocument();
  });

  it("says nothing was recorded when every count is zero", async () => {
    serve({
      userGrowth: [{ date: "Dec 1", count: 0 }],
      revenueByMonth: [],
      disputesByStatus: [],
      subscriptionsByTier: [],
      topFeatures: [],
    });
    render(<AdminAnalyticsPage />);
    expect(
      await screen.findAllByText("Nothing recorded for this period."),
    ).toHaveLength(5);
  });

  it("asks again for the chosen range", async () => {
    const ranges: (string | null)[] = [];
    server.use(
      rest.get(URL, (req, res, ctx) => {
        ranges.push(req.url.searchParams.get("range"));
        return res(ctx.json(REPORT));
      }),
    );
    render(<AdminAnalyticsPage />);
    await screen.findByText("$1,299");
    fireEvent.change(screen.getByLabelText("Time range"), {
      target: { value: "90d" },
    });
    await screen.findByText("$1,299");
    expect(ranges).toEqual(["30d", "90d"]);
  });

  it("reports a failure and retries", async () => {
    server.use(rest.get(URL, (_req, res, ctx) => res(ctx.status(500))));
    render(<AdminAnalyticsPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load analytics.",
    );
    serve(REPORT);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("$1,299")).toBeInTheDocument();
  });
});
