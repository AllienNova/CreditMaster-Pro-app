import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import TradelinesPage from "../page";

const TRADELINES = "http://localhost/api/marketplace/tradelines";
const PROVIDERS = "http://localhost/api/marketplace/providers";
const SELLER = { id: "s-1", name: "Real Seller", website: "https://seller.test" };
const FAILED = "Couldn't load tradelines. Please try again.";

function line(over: Record<string, unknown> = {}) {
  return {
    id: "t-1",
    providerId: "s-1",
    creditLimit: 40000,
    ageMonths: 72,
    utilization: 6,
    price: 799,
    estimatedScoreImpact: 42,
    valueScore: 5.3,
    bureausReporting: ["Experian", "Equifax"],
    available: true,
    ...over,
  };
}

function serve(lines: unknown[], sellers: unknown[] = [SELLER]) {
  server.use(
    rest.get(TRADELINES, (_req, res, ctx) =>
      res(ctx.json({ success: true, data: lines })),
    ),
    rest.get(PROVIDERS, (_req, res, ctx) =>
      res(ctx.json({ success: true, data: sellers })),
    ),
  );
}

const prices = () =>
  screen.getAllByText("Price").map((dt) => dt.nextSibling?.textContent);

describe("Tradelines", () => {
  it("shows the account's facts and never a score gain", async () => {
    serve([line()]);
    render(<TradelinesPage />);

    expect(await screen.findByText("Real Seller")).toBeInTheDocument();
    expect(screen.getByText("Showing 1 tradeline")).toBeInTheDocument();
    expect(screen.getByText("6 years")).toBeInTheDocument();
    expect(screen.queryByText(/42|\bpts\b|Impact|5\.3/)).not.toBeInTheDocument();
    expect(screen.getByText(/It\s+may do nothing/)).toBeInTheDocument();
  });

  it("sorts and filters by real terms", async () => {
    serve([
      line({ id: "a", price: 900, creditLimit: 30000, ageMonths: 20 }),
      line({ id: "b", price: 300, creditLimit: 6000, ageMonths: 130, available: false, bureausReporting: [] }),
    ]);
    render(<TradelinesPage />);
    await screen.findByText("Showing 2 tradelines");
    expect(prices()).toEqual(["$300", "$900"]);

    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "limit");
    expect(prices()).toEqual(["$900", "$300"]);
    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "age");
    expect(prices()).toEqual(["$300", "$900"]);

    await userEvent.selectOptions(screen.getByLabelText("Credit limit"), "10000");
    expect(prices()).toEqual(["$900"]);
    await userEvent.selectOptions(screen.getByLabelText("Account age"), "60");
    expect(screen.getByRole("status")).toHaveTextContent(
      "No tradelines match your filters",
    );
  });

  it("drops the sample sellers that shipped with the database", async () => {
    serve([line()], [{ ...SELLER, website: "https://tradelinepro.example.com" }]);
    render(<TradelinesPage />);

    expect(
      await screen.findByText("No tradelines are listed yet"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Real Seller")).not.toBeInTheDocument();
  });

  it.each([
    ["the route fails", () => rest.get(TRADELINES, (_q, res, ctx) => res(ctx.status(500)))],
    ["success is false", () => rest.get(TRADELINES, (_q, res, ctx) => res(ctx.json({ success: false })))],
    ["the network drops", () => rest.get(TRADELINES, (_q, res) => res.networkError("offline"))],
    ["sellers cannot be read", () => rest.get(PROVIDERS, (_q, res, ctx) => res(ctx.status(500)))],
  ])("shows an error, not an empty list, when %s", async (_name, handler) => {
    serve([line()]);
    server.use(handler());
    render(<TradelinesPage />);

    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(screen.queryByText(/listed yet/)).not.toBeInTheDocument();

    serve([line()]);
    await userEvent.click(
      within(screen.getByRole("alert")).getByRole("button", { name: "Retry" }),
    );
    expect(await screen.findByText("Real Seller")).toBeInTheDocument();
  });
});
