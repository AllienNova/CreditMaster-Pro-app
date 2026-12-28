/**
 * The panel used to show a "success probability", score points and a dispute
 * reason for each item. All were constants. It now shows the user's own
 * negative items and what to compare.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import ItemsToCheck from "../ItemsToCheck";

const URL = "http://localhost/api/financial/disputes/ai-strategy";

const respondWith = (data: unknown, status = 200) =>
  server.use(
    rest.get(URL, (_req, res, ctx) => res(ctx.status(status), ctx.json({ data }))),
  );

const item = {
  id: "a-1",
  description: "Example Collections — collection account",
  bureau: "transunion",
  questions: ["Is this account yours?", "Is the balance right?"],
};

describe("ItemsToCheck", () => {
  it("lists each item with its bureau and questions", async () => {
    respondWith({ items: [item], accountsRead: 3 });
    render(<ItemsToCheck />);

    expect(await screen.findByText(item.description)).toBeInTheDocument();
    expect(screen.getByText("TransUnion")).toBeInTheDocument();
    expect(screen.getByText("Is the balance right?")).toBeInTheDocument();
    expect(screen.getByText(/dispute only what is wrong/i)).toBeInTheDocument();
  });

  it("shows no percentages, points or success claims", async () => {
    respondWith({ items: [item], accountsRead: 1 });
    const { container } = render(<ItemsToCheck />);
    await screen.findByText(item.description);
    expect(container.textContent).not.toMatch(/%|points|success|probability/i);
  });

  it("says the reports are clean only when accounts were read", async () => {
    respondWith({ items: [], accountsRead: 2 });
    render(<ItemsToCheck />);
    expect(
      await screen.findByText("Your stored reports show no negative items."),
    ).toBeInTheDocument();
  });

  it("points to credit reports when none is stored", async () => {
    respondWith({ items: [], accountsRead: 0 });
    render(<ItemsToCheck />);
    expect(
      await screen.findByRole("link", { name: "See your credit reports" }),
    ).toHaveAttribute("href", "/credit-reports");
    expect(screen.queryByText(/no negative items/i)).not.toBeInTheDocument();
  });

  it("reports a failed load and loads again on retry", async () => {
    respondWith(null, 500);
    render(<ItemsToCheck />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "could not be loaded",
    );

    respondWith({ items: [item], accountsRead: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(item.description)).toBeInTheDocument();
  });
});
