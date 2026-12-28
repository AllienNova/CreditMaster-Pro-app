import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import BadgesPage from "../page";

const URL = "http://localhost/api/gamification/badges";
const badge = (id: string, name: string, category: string) => ({
  id,
  code: id,
  name,
  description: `How to get ${name}`,
  icon: "💵",
  category,
  rarity: "common",
  xpReward: 100,
});
const BADGES = {
  earned: [{ badge: badge("a", "First $100", "savings"), earnedAt: "2026-03-04T12:00:00Z" }],
  inProgress: [{ badge: badge("b", "Week streak", "streak"), progressPercent: 40 }],
  locked: [badge("c", "Debt free", "debt")],
};

const serve = (body: Record<string, unknown>, status = 200) =>
  server.use(rest.get(URL, (_req, res, ctx) => res(ctx.status(status), ctx.json(body))));

it("shows when a badge was earned and how far a started one is", async () => {
  serve(BADGES);
  render(<BadgesPage />);
  expect(await screen.findByText("1 of 3 earned")).toBeInTheDocument();
  expect(screen.getByText(new Date("2026-03-04T12:00:00Z").toLocaleDateString())).toBeInTheDocument();
  expect(screen.getByText("40%")).toBeInTheDocument();
});

it("filters by category and says when one is empty", async () => {
  serve(BADGES);
  render(<BadgesPage />);
  const debt = await screen.findByRole("button", { name: "Debt" });
  await userEvent.click(debt);
  expect(debt).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("Debt free")).toBeInTheDocument();
  expect(screen.queryByText("First $100")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Taxes" }));
  expect(screen.getByText("No badges for taxes yet.")).toBeInTheDocument();
});

it("opens a badge in a dialog that can be closed", async () => {
  serve(BADGES);
  render(<BadgesPage />);
  await userEvent.click(await screen.findByRole("button", { name: /Debt free/ }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText("How to get Debt free")).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole("button", { name: /close/i }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("says there are none when the list is empty", async () => {
  serve({ earned: [], inProgress: [], locked: [] });
  render(<BadgesPage />);
  expect(await screen.findByText("There are no badges yet.")).toBeInTheDocument();
});

it("offers a retry when the badges cannot be read", async () => {
  serve({ error: "no" }, 500);
  render(<BadgesPage />);
  const retry = await screen.findByRole("button", { name: "Try again" });
  serve(BADGES);
  await userEvent.click(retry);
  expect(await screen.findByText("1 of 3 earned")).toBeInTheDocument();
});
