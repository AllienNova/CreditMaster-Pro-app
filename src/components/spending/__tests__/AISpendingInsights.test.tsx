/**
 * AISpendingInsights against the shared mock server.
 *
 * The mock still answers with the fields the old card drew (a 72/100 score,
 * $450 of "potential savings", reduction advice). The API computes none of
 * those, so these tests pin that the card ignores them.
 */

import React from "react";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/__tests__/utils/test-utils";
import AISpendingInsights from "@/components/financial/AISpendingInsights";
import { server } from "@/__tests__/mocks/server";
import { rest } from "msw";

const mockUser = { id: "test-user", email: "test@example.com" };
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));

const HEADING = "What changed in the last 90 days";

const failOnce = () =>
  server.use(
    rest.get(
      "http://localhost/api/financial/spending/ai-insights",
      (_req, res, ctx) => res.once(ctx.status(500), ctx.json({ error: "x" })),
    ),
  );

describe("AISpendingInsights", () => {
  it("announces that it is loading", async () => {
    renderWithProviders(<AISpendingInsights />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading spending insights",
    );
    await screen.findByRole("heading", { name: HEADING });
  });

  it("lists an unusual charge with its usual amount and severity", async () => {
    renderWithProviders(<AISpendingInsights />);

    expect(await screen.findByText("Unusual charges (1)")).toBeInTheDocument();
    expect(
      screen.getByText("Unusual spending spike in Shopping category"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("$450.00, usually about $200.00, Amazon, Shopping"),
    ).toBeInTheDocument();
    expect(screen.getByText("Worth a look")).toBeInTheDocument();
  });

  it("shows how each category changed", async () => {
    renderWithProviders(<AISpendingInsights />);

    expect(await screen.findByText("Spending by category")).toBeInTheDocument();
    expect(screen.getByText("Dining")).toBeInTheDocument();
    expect(
      screen.getByText(/^Up 25\.0% from \$\d+ in the previous 90 days$/),
    ).toBeInTheDocument();
  });

  it("shows no score, savings or reduction advice", async () => {
    renderWithProviders(<AISpendingInsights />);
    await screen.findByRole("heading", { name: HEADING });

    expect(screen.queryByText(/\/100/)).not.toBeInTheDocument();
    expect(screen.queryByText(/savings/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Set dining budget/i)).not.toBeInTheDocument();
  });

  it("says the read failed, and loads on retry", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    failOnce();
    renderWithProviders(<AISpendingInsights />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Spending insights could not be loaded.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("heading", { name: HEADING }),
    ).toBeInTheDocument();
  });
});
