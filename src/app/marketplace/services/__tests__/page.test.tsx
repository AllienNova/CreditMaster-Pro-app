import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import ServicesPage from "../page";
import AttorneysPage from "../../attorneys/page";
import CoachingPage from "../../coaching/page";

const PROVIDERS = "http://localhost/api/marketplace/providers";

function serve(data: unknown[]) {
  server.use(
    rest.get(PROVIDERS, (_req, res, ctx) =>
      res(ctx.json({ success: true, data })),
    ),
  );
}

describe("Credit repair services", () => {
  it("lists a real provider without a rating, grade or verified mark", async () => {
    serve([
      {
        id: "p-1",
        name: "Real Repair LLC",
        website: "https://repair.test",
        rating: 4.9,
        reviewCount: 321,
        bbbRating: "A+",
        verified: true,
      },
    ]);
    render(<ServicesPage />);

    expect(await screen.findByText("Real Repair LLC")).toBeInTheDocument();
    expect(screen.queryByText(/4\.9|321|A\+|Verified/)).not.toBeInTheDocument();
    expect(screen.getByText(/has not checked or endorsed/)).toBeInTheDocument();
  });

  it("offers the letter writer when nobody is listed, with the free option first", async () => {
    serve([]);
    render(<ServicesPage />);

    expect(
      await screen.findByText("No credit repair services are listed yet"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Draft a dispute letter" }),
    ).toHaveAttribute("href", "/disputes/new");
    expect(screen.getByText(/yourself is free/)).toBeInTheDocument();
  });

  it("shows an error with a retry when the read fails", async () => {
    server.use(rest.get(PROVIDERS, (_req, res, ctx) => res(ctx.status(500))));
    render(<ServicesPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/unavailable/);
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByText(/listed yet/)).not.toBeInTheDocument();
  });
});

describe("Attorneys and coaching", () => {
  it.each([
    [AttorneysPage, "No law firms are listed yet"],
    [CoachingPage, "No coaching practices are listed yet"],
  ])("says when nobody is listed", async (Page, text) => {
    serve([]);
    render(<Page />);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
});
