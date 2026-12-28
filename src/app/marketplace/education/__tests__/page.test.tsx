/**
 * Education Library — real-catalogue wiring regression coverage.
 *
 * The page had no fetch. `mockCourses` shipped a `progress` field — 75, 30, 0,
 * 100, 50 — so every reader was told they were three-quarters through one
 * course and had finished another, under a button reading "Continue" that had
 * no onClick. Nothing records progress: there is no enrolment table and no
 * lesson store. The most important tests in this file are the ones asserting
 * that no percentage and no "Continue" survive.
 *
 * Meanwhile `marketplace_products` had a seeded education row all along
 * (migration 20251218000000:416), reachable at
 * GET /api/marketplace/products?category=education.
 *
 * ON MOCKING: MSW handler override, not `global.fetch` — `server.listen()`
 * runs in a beforeAll that fires after module evaluation, so a module-level
 * fetch reassignment gets overwritten.
 */

import fs from "fs";
import path from "path";
import { render, screen, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import EducationPage from "../page";

const PRODUCTS = "http://localhost/api/marketplace/products";
const PROVIDERS = "http://localhost/api/marketplace/providers";
const SELLER = { id: "s-1", name: "Open School", website: "https://school.test" };

/** The shape the products route returns. */
const CREDIT_MASTERY = {
  providerId: "s-1",
  id: "prod-edu-1",
  name: "Credit Mastery Course",
  description: "Complete credit education program with certification",
  category: "education",
  price: 199,
  priceType: "one_time",
  rating: 4.9,
  reviewCount: 287,
  features: {
    modules: 12,
    hours: 24,
    certificate: true,
    lifetime_access: true,
  },
};

function serve(products: unknown[] = [CREDIT_MASTERY], sellers = [SELLER]) {
  server.use(
    rest.get(PROVIDERS, (_req, res, ctx) =>
      res(ctx.json({ success: true, data: sellers })),
    ),
    rest.get(PRODUCTS, (_req, res, ctx) =>
      res(ctx.json({ success: true, data: products })),
    ),
  );
}

afterEach(cleanup);

describe("Education — the real catalogue", () => {
  it("says the courses could not be read instead of showing none", async () => {
    serve();
    server.use(rest.get(PRODUCTS, (_req, res, ctx) => res(ctx.status(500))));
    render(<EducationPage />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("renders the course the route returned", async () => {
    serve();

    render(<EducationPage />);

    expect(await screen.findByText("Credit Mastery Course")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Complete credit education program with certification",
      ),
    ).toBeInTheDocument();
  });

  it("shows the price with its cadence", async () => {
    serve();

    render(<EducationPage />);

    expect(await screen.findByText("$199.00")).toBeInTheDocument();
    expect(screen.getByText("one-time")).toBeInTheDocument();
  });

  it("names the seller and shows no rating", async () => {
    serve();

    render(<EducationPage />);

    expect(await screen.findByText("Sold by Open School")).toBeInTheDocument();
    expect(screen.queryByText(/reviews|4\.9/)).not.toBeInTheDocument();
  });

  it("drops a course sold by a sample company", async () => {
    serve(
      [CREDIT_MASTERY],
      [{ ...SELLER, website: "https://creditacademy.example.com" }],
    );

    render(<EducationPage />);

    expect(
      await screen.findByText("No courses are listed yet"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Credit Mastery Course")).not.toBeInTheDocument();
  });

  it("lists the features the row declares", async () => {
    serve();

    render(<EducationPage />);

    expect(await screen.findByText("Modules: 12")).toBeInTheDocument();
    expect(screen.getByText("Hours: 24")).toBeInTheDocument();
    expect(screen.getByText("Certificate")).toBeInTheDocument();
    expect(screen.getByText("Lifetime access")).toBeInTheDocument();
  });

  it("renders a course whose features object is the column default", async () => {
    serve([{ id: "bare", providerId: "s-1", name: "Bare Course", price: 10, features: {} }]);

    render(<EducationPage />);

    expect(await screen.findByText("Bare Course")).toBeInTheDocument();
  });

  it("requests the education category, not the whole catalogue", async () => {
    serve();
    let lastUrl = "";
    server.use(
      rest.get(PRODUCTS, (req, res, ctx) => {
        lastUrl = req.url.search;
        return res(ctx.json({ success: true, data: [CREDIT_MASTERY] }));
      }),
    );

    render(<EducationPage />);
    await screen.findByText("Credit Mastery Course");

    expect(lastUrl).toContain("category=education");
  });
});

describe("Education — nothing claims the reader's progress", () => {
  it("shows no percentage anywhere", async () => {
    serve();

    render(<EducationPage />);
    await screen.findByText("Credit Mastery Course");

    // 75%, 30%, 100%, 50% were rendered to every visitor alike.
    expect(screen.queryByText(/\d+%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Progress/i)).not.toBeInTheDocument();
  });

  it("offers no Continue or Review button, because nothing was started", async () => {
    serve();

    render(<EducationPage />);
    await screen.findByText("Credit Mastery Course");

    for (const label of [/^Continue$/, /^Review$/, /^Start Course$/]) {
      expect(screen.queryByRole("button", { name: label })).not.toBeInTheDocument();
    }
  });

  it("shows none of the invented course titles", async () => {
    serve();

    render(<EducationPage />);
    await screen.findByText("Credit Mastery Course");

    for (const title of [
      "Credit Score Fundamentals",
      "Understanding Your Credit Report",
    ]) {
      expect(screen.queryByText(title)).not.toBeInTheDocument();
    }
  });
});

describe("Education — the empty and failed states invent nothing", () => {
  it("says the catalogue is empty rather than showing a course", async () => {
    serve([]);

    render(<EducationPage />);

    expect(
      await screen.findByText("No courses are listed yet"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Credit Score Fundamentals/)).not.toBeInTheDocument();
  });

  it("says the catalogue is unavailable when the route fails", async () => {
    server.use(rest.get(PRODUCTS, (_req, res, ctx) => res(ctx.status(500))));

    render(<EducationPage />);

    expect(
      await screen.findByText(/The course list is unavailable/i),
    ).toBeInTheDocument();
  });

  it("says the catalogue is unreachable when the network drops", async () => {
    server.use(rest.get(PRODUCTS, (_req, res) => res.networkError("offline")));

    render(<EducationPage />);

    expect(
      await screen.findByText(/could not load the course list/i),
    ).toBeInTheDocument();
  });

  it("states plainly that Fynvita publishes no guides yet", async () => {
    serve();

    render(<EducationPage />);

    // The Articles tab used to fill this space with five invented pieces.
    expect(
      await screen.findByText(/has not published its own guides yet/i),
    ).toBeInTheDocument();
  });
});

describe("Education — the constants are gone", () => {
  const raw = fs.readFileSync(
    path.join(process.cwd(), "src/app/marketplace/education/page.tsx"),
    "utf8",
  );
  const source = raw
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

  it.each(["mockCourses", "mockArticles"])(
    "no longer declares %s",
    (name) => {
      expect(source).not.toContain(name);
    },
  );

  it("holds no progress field", () => {
    expect(source).not.toContain("progress");
  });

  it("reads the live products route", () => {
    expect(source).toContain("/api/marketplace/products?category=education");
  });
});
