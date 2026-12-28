import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import BackupCodesManagement from "../BackupCodesManagement";

const mockUser = { id: "u-1" };
jest.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: { access_token: "t" } } }),
    },
  }),
}));

const URL = "http://localhost/api/auth/backup-codes";
const GENERATE = /generate/i;

function serve(count: { status?: number; remaining?: number }, post = 200) {
  server.use(
    rest.get(URL, (_req, res, ctx) =>
      res(
        ctx.status(count.status ?? 200),
        ctx.json({ remaining: count.remaining }),
      ),
    ),
    rest.post(URL, (_req, res, ctx) =>
      res(ctx.status(post), ctx.json({ codes: ["code-one", "code-two"] })),
    ),
  );
}

afterEach(() => jest.restoreAllMocks());

it("asks before replacing codes when the count is unknown", async () => {
  serve({ status: 500 });
  const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
  render(<BackupCodesManagement />);
  await userEvent.click(screen.getByRole("button", { name: GENERATE }));
  expect(confirm).toHaveBeenCalled();
  expect(screen.queryByText("code-one")).not.toBeInTheDocument();
});

it("says copied only once the clipboard has the codes", async () => {
  serve({ remaining: 8 });
  jest.spyOn(window, "confirm").mockReturnValue(true);
  const user = userEvent.setup();
  const write = jest.spyOn(navigator.clipboard, "writeText");
  render(<BackupCodesManagement />);
  expect(await screen.findByText("8 codes remaining")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: GENERATE }));
  expect(await screen.findByText("code-one")).toBeInTheDocument();
  const copy = screen.getByRole("button", { name: /copy/i });

  write.mockRejectedValueOnce(new Error("blocked"));
  await user.click(copy);
  expect(await screen.findByRole("alert")).toHaveTextContent("not copied");

  write.mockResolvedValueOnce(undefined);
  await user.click(copy);
  expect(await screen.findByText("Backup codes copied.")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("asks for two-factor when the route refuses", async () => {
  serve({ remaining: 0 }, 403);
  render(<BackupCodesManagement />);
  await screen.findByRole("button", { name: GENERATE });
  jest.spyOn(window, "confirm").mockReturnValue(true);
  await userEvent.click(screen.getByRole("button", { name: GENERATE }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Complete two-factor authentication",
  );
});
