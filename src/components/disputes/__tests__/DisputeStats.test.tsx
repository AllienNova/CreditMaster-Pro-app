/**
 * Dispute stats — wrong-endpoint regression coverage.
 *
 * This asked `GET /api/disputes` — the paginated LIST — for a `.stats` key it
 * has never returned. `stats` stayed null, and the component returns null
 * while it is, so the whole stats row was absent from the disputes screen with
 * no error anywhere. `/api/disputes/stats`, which returns exactly these
 * numbers, already existed.
 *
 * ON MOCKING: MSW handler override, not `global.fetch`.
 */

import { render, screen, cleanup, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import DisputeStats from "../DisputeStats";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "u-1" }, loading: false }),
}));

const STATS = "http://localhost/api/disputes/stats";
const LIST = "http://localhost/api/disputes";

function stats(over: Record<string, unknown> = {}) {
  return {
    total: 12,
    active: 5,
    resolved: 7,
    successRate: 58.3,
    avgResolutionDays: 31,
    ...over,
  };
}

describe("DisputeStats", () => {
  afterEach(cleanup);

  it("renders the numbers from the stats endpoint", async () => {
    server.use(
      rest.get(STATS, (_req, res, ctx) =>
        res(ctx.json({ success: true, data: stats() }))
      )
    );

    render(<DisputeStats />);

    expect(await screen.findByText("12")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.getByText("58%")).toBeInTheDocument();
  });

  it("does not read the paginated list endpoint", async () => {
    // If the component regresses to `/api/disputes`, this handler answers with
    // the list's real shape — which carries no `.stats` — and nothing renders.
    let listWasCalled = false;
    server.use(
      rest.get(LIST, (_req, res, ctx) => {
        listWasCalled = true;
        return res(ctx.json({ success: true, data: { items: [], total: 0 } }));
      }),
      rest.get(STATS, (_req, res, ctx) =>
        res(ctx.json({ success: true, data: stats({ total: 3 }) }))
      )
    );

    render(<DisputeStats />);

    await screen.findByText("3");
    expect(listWasCalled).toBe(false);
  });

  it("renders nothing when the endpoint fails", async () => {
    server.use(
      rest.get(STATS, (_req, res, ctx) =>
        res(ctx.status(500), ctx.json({ success: false, error: "boom" }))
      )
    );

    const { container } = render(<DisputeStats />);

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("renders nothing when the envelope carries no data", async () => {
    server.use(
      rest.get(STATS, (_req, res, ctx) => res(ctx.json({ success: true })))
    );

    const { container } = render(<DisputeStats />);

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
