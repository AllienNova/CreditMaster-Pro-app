/** System logs: nothing collects them, so the page offers nothing to act on. */
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import AdminLogsPage from "../page";

const URL = "http://localhost/api/admin/logs";

it("retries a failure, then shows the server's sentence and no controls", async () => {
  server.use(rest.get(URL, (_q, res, ctx) => res(ctx.status(500))));
  render(<AdminLogsPage />);
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  server.use(
    rest.get(URL, (_q, res, ctx) =>
      res(ctx.json({ logs: [], message: "Not collected yet." })),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Not collected yet.")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByRole("table")).toBeNull();
});
