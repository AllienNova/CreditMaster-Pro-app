import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import ConnectedAccountsPage from "../page";

const BANKS = "http://localhost/api/financial/connections";
const BUREAUS = "http://localhost/api/credit-bureau/connect";
const BANK = {
  id: "b-1",
  institutionName: "First Bank",
  status: "active",
  accounts: [{ id: "a-1", name: "Checking", lastSynced: null }],
};

function serve(banks: object[], bureauStatus = 200, bureaus: object[] = []) {
  server.use(
    rest.get(BANKS, (_req, res, ctx) => res(ctx.json({ connections: banks }))),
    rest.get(BUREAUS, (_req, res, ctx) =>
      res(ctx.status(bureauStatus), ctx.json({ data: bureaus })),
    ),
  );
}

describe("ConnectedAccountsPage", () => {
  it("still lists banks when the bureau read fails", async () => {
    serve([BANK], 500);
    render(<ConnectedAccountsPage />);
    expect(await screen.findByText("First Bank")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a bureau only when something is on file for it", async () => {
    serve([], 200, [
      { bureau: "experian", connected: true, last_pull_date: null },
      { bureau: "equifax", connected: false, last_pull_date: null },
    ]);
    render(<ConnectedAccountsPage />);
    expect(await screen.findByText("experian")).toBeInTheDocument();
    expect(screen.queryByText("equifax")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Link one from your finances" }),
    ).toHaveAttribute("href", "/financial");
  });

  it("offers a retry when the banks cannot be read", async () => {
    server.use(
      rest.get(BANKS, (_req, res, ctx) => res(ctx.status(500))),
      rest.get(BUREAUS, (_req, res) => res.networkError("down")),
    );
    render(<ConnectedAccountsPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load your linked banks.",
    );
    serve([BANK]);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("First Bank")).toBeInTheDocument();
  });

  it.each([
    ["a refusal", 500, false],
    ["a dropped connection", 0, true],
  ])("keeps the bank listed after %s", async (_label, status, dropped) => {
    jest.spyOn(window, "confirm").mockReturnValue(true);
    serve([BANK]);
    server.use(
      rest.delete(`${BANKS}/b-1`, (_req, res, ctx) =>
        dropped ? res.networkError("down") : res(ctx.status(status)),
      ),
    );
    render(<ConnectedAccountsPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Disconnect First Bank" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "It is still linked.",
    );
    expect(screen.getByText("First Bank")).toBeInTheDocument();
  });

  it("drops the bank once the server confirms", async () => {
    jest.spyOn(window, "confirm").mockReturnValue(true);
    serve([BANK]);
    server.use(
      rest.delete(`${BANKS}/b-1`, (_req, res, ctx) => res(ctx.json({}))),
    );
    render(<ConnectedAccountsPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Disconnect First Bank" }),
    );
    await waitFor(() =>
      expect(screen.queryByText("First Bank")).not.toBeInTheDocument(),
    );
  });

  it("shows what a bank needs and when each source was last read", async () => {
    const now = new Date().toISOString();
    serve(
      [
        {
          id: "b-2",
          institutionName: null,
          status: "needs_attention",
          accounts: [
            { id: "a-1", name: "Checking", lastSynced: now },
            { id: "a-2", name: "Savings", lastSynced: now },
          ],
        },
      ],
      200,
      [{ bureau: "experian", connected: false, last_pull_date: now }],
    );
    render(<ConnectedAccountsPage />);
    expect(await screen.findByText("Unnamed institution")).toBeInTheDocument();
    expect(
      screen.getByText("Your bank needs you to sign in again."),
    ).toBeInTheDocument();
    expect(screen.getByText("Needs attention")).toBeInTheDocument();
    expect(screen.getByText("experian")).toBeInTheDocument();
  });
});
