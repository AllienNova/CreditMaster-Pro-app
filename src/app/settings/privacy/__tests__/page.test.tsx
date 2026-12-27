/**
 * /settings/privacy: consents, the data export and account deletion, at the
 * level of the requests they send.
 *
 * Deletion answers carry what is left: the cascade rolls back ("failed",
 * nothing erased) or the data is erased and only the sign-in remains
 * ("partial"). Every failure used to read "Nothing was removed", including a
 * partial erasure and answers that prove nothing (a lost answer, a 401 from an
 * account already deleted).
 *
 * Network is mocked with MSW handlers, never global.fetch. The redirect after
 * a deletion cannot be asserted (jsdom will not let window.location be
 * redefined), so the success branch is asserted by what it does first.
 */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import PrivacySettingsPage from "../page";

const mockSignOut = jest.fn();
jest.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { signOut: () => mockSignOut() } }),
}));

const CONSENT = "http://localhost/api/privacy/consent";
const EXPORT = "http://localhost/api/privacy/export";
const DELETE = "http://localhost/api/privacy/delete";

const NOT_DELETED =
  "Your account was not deleted, and nothing was removed. Please try again, or contact support if this keeps happening.";
const PARTIAL =
  "Your data was deleted, but your sign-in couldn't be closed. Select Permanently delete again to finish, or contact support.";

function consents(rows: unknown[] = []) {
  server.use(rest.get(CONSENT, (_req, res, ctx) => res(ctx.json({ data: { consents: rows } }))));
}

/** jsdom's Blob has no text(). */
function readBlob(blob: Blob): Promise<string> {
  return new Promise((done) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.readAsText(blob);
  });
}

async function confirmDeletion(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Delete my account" }));
  await user.type(screen.getByLabelText("Type DELETE to confirm"), "DELETE");
  await user.click(screen.getByRole("button", { name: "Permanently delete" }));
}

beforeEach(() => {
  mockSignOut.mockResolvedValue({ error: null });
});

describe("consents", () => {
  it("shows the server's latest consent per type, defaulting to off", async () => {
    consents([
      { consentType: "analytics", granted: true, timestamp: "2026-10-02" },
      { consentType: "analytics", granted: false, timestamp: "2026-10-01" },
    ]);
    render(<PrivacySettingsPage />);

    const analytics = await screen.findByRole("switch", { name: "Product analytics" });
    expect(analytics).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "Share data with partners" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("records a toggle with the consent API", async () => {
    consents();
    let sent: unknown;
    server.use(
      rest.post(CONSENT, async (req, res, ctx) => {
        sent = await req.json();
        return res(ctx.json({ success: true }));
      }),
    );
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);

    const ai = await screen.findByRole("switch", { name: "AI-powered insights" });
    await user.click(ai);

    expect(await screen.findByText("Preference saved.")).toBeInTheDocument();
    expect(ai).toHaveAttribute("aria-checked", "true");
    expect(sent).toEqual({ consentType: "ai_processing", granted: true });
  });

  it("rolls a toggle back when the server rejects it", async () => {
    consents();
    server.use(rest.post(CONSENT, (_req, res, ctx) => res(ctx.status(500), ctx.json({ error: "nope" }))));
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);

    const marketing = await screen.findByRole("switch", { name: "Product news and offers" });
    await user.click(marketing);

    expect(
      await screen.findByText("We couldn't save that preference. Please try again."),
    ).toBeInTheDocument();
    expect(marketing).toHaveAttribute("aria-checked", "false");
  });

  // One shared slot re-enabled a switch whose save was still in flight as soon
  // as another switch's save ended, so a second save for the same type could
  // reach the ledger before the first.
  it("keeps a switch disabled until its own save ends, whatever the others do", async () => {
    consents();
    const release = new Map<string, () => void>();
    server.use(
      rest.post(CONSENT, async (req, res, ctx) => {
        const { consentType } = (await req.json()) as { consentType: string };
        await new Promise<void>((done) => release.set(consentType, done));
        return res(ctx.json({ success: true }));
      }),
    );
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);
    const analytics = await screen.findByRole("switch", { name: "Product analytics" });
    const marketing = screen.getByRole("switch", { name: "Product news and offers" });

    await user.click(analytics);
    await user.click(marketing);
    await waitFor(() => expect(release.size).toBe(2));
    release.get("marketing")?.();

    await waitFor(() => expect(marketing).toBeEnabled());
    expect(analytics).toBeDisabled();
    release.get("analytics")?.();
    await waitFor(() => expect(analytics).toBeEnabled());
  });
});

describe("data export", () => {
  let downloads: Array<{ href: string; download: string }>;
  let exported: Blob[];

  beforeEach(() => {
    consents();
    downloads = [];
    exported = [];
    URL.createObjectURL = jest.fn((blob: Blob) => {
      exported.push(blob);
      return "blob:export";
    });
    URL.revokeObjectURL = jest.fn();
    jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push({ href: this.href, download: this.download });
    });
  });

  it("asks for the JSON export and saves what it holds as a dated file", async () => {
    let asked: string | null = null;
    server.use(
      rest.get(EXPORT, (req, res, ctx) => {
        asked = req.url.searchParams.get("format");
        return res(ctx.json({ success: true, data: { profile: { id: "u1" } } }));
      }),
    );
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);

    await user.click(await screen.findByRole("button", { name: "Download my data" }));

    expect(await screen.findByText("Your data export has downloaded.")).toBeInTheDocument();
    expect(asked).toBe("json");
    expect(downloads).toEqual([
      { href: "blob:export", download: expect.stringMatching(/^fynvita-data-export-\d{4}-\d{2}-\d{2}\.json$/) },
    ]);
    expect(JSON.parse(await readBlob(exported[0]))).toEqual({ profile: { id: "u1" } });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:export");
  });

  it("says so, and saves nothing, when the export fails", async () => {
    server.use(rest.get(EXPORT, (_req, res, ctx) => res(ctx.status(500), ctx.json({ error: "x" }))));
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);

    await user.click(await screen.findByRole("button", { name: "Download my data" }));

    expect(
      await screen.findByText("We couldn't prepare your export. Please try again in a few minutes."),
    ).toBeInTheDocument();
    expect(downloads).toEqual([]);
    expect(screen.getByRole("button", { name: "Download my data" })).toBeEnabled();
  });
});

describe("account deletion", () => {
  beforeEach(() => consents());

  it("only enables permanent deletion after typing DELETE", async () => {
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);

    await user.click(await screen.findByRole("button", { name: "Delete my account" }));
    const confirmBtn = screen.getByRole("button", { name: "Permanently delete" });
    expect(confirmBtn).toBeDisabled();

    await user.type(screen.getByLabelText("Type DELETE to confirm"), "delete");
    expect(confirmBtn).toBeDisabled();
    await user.clear(screen.getByLabelText("Type DELETE to confirm"));
    await user.type(screen.getByLabelText("Type DELETE to confirm"), "DELETE");
    expect(confirmBtn).toBeEnabled();
  });

  it("sends the confirmation, then signs out and leaves once the account is deleted", async () => {
    let sent: unknown;
    server.use(
      rest.post(DELETE, async (req, res, ctx) => {
        sent = await req.json();
        return res(ctx.json({ success: true, status: "completed" }));
      }),
    );
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);

    await confirmDeletion(user);

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
    expect(sent).toEqual({ confirm: "DELETE" });
    expect(screen.getByRole("button", { name: "Deleting…" })).toBeDisabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["rate-limited", 429, { error: "Too Many Requests" }],
    ["forbidden", 403, { error: "Forbidden" }],
    ["rolled back", 500, { success: false, error: "Account erasure failed", status: "failed" }],
  ])("says nothing was removed only when it knows: %s", async (_why, status, body) => {
    server.use(rest.post(DELETE, (_req, res, ctx) => res(ctx.status(status), ctx.json(body))));
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);

    await confirmDeletion(user);

    expect(await screen.findByText(NOT_DELETED)).toBeInTheDocument();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Permanently delete" })).toBeEnabled();
  });

  it("says the data is gone when only the sign-in remains, and lets the user finish", async () => {
    let attempts = 0;
    server.use(
      rest.post(DELETE, (_req, res, ctx) => {
        attempts += 1;
        return attempts === 1
          ? res(ctx.status(500), ctx.json({ success: false, error: "Account erasure incomplete", status: "partial" }))
          : res(ctx.json({ success: true, status: "completed" }));
      }),
    );
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);

    await confirmDeletion(user);
    expect(await screen.findByText(PARTIAL)).toBeInTheDocument();
    expect(screen.queryByText(/nothing was removed/)).not.toBeInTheDocument();
    expect(mockSignOut).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Permanently delete" }));

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
    expect(attempts).toBe(2);
  });

  it.each([
    ["the request never got an answer", () => rest.post(DELETE, (_req, res) => res.networkError("offline"))],
    ["a 401, which a deleted account also answers", () => rest.post(DELETE, (_req, res, ctx) => res(ctx.status(401), ctx.json({ error: "Unauthorized" })))],
    ["a gateway error", () => rest.post(DELETE, (_req, res, ctx) => res(ctx.status(503), ctx.text("Service Unavailable")))],
    ["an unknown outcome", () => rest.post(DELETE, (_req, res, ctx) => res(ctx.status(500), ctx.json({ success: false, status: "unknown" })))],
    ["a gateway's error, whatever its body says", () => rest.post(DELETE, (_req, res, ctx) => res(ctx.status(502), ctx.json({ status: "failed" })))],
  ])("signs out and says it couldn't confirm, after %s", async (_why, handler) => {
    server.use(handler());
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);

    await confirmDeletion(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't confirm whether your account was deleted",
    );
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/auth/login");
    expect(screen.queryByText(/nothing was removed/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Permanently delete" })).not.toBeInTheDocument();
  });

  it("does not say nothing was removed when finishing a partial deletion is refused", async () => {
    consents();
    let attempts = 0;
    server.use(
      rest.post(DELETE, (_req, res, ctx) => {
        attempts += 1;
        return attempts === 1
          ? res(ctx.status(500), ctx.json({ success: false, status: "partial" }))
          : res(ctx.status(429), ctx.json({ error: "Too Many Requests" }));
      }),
    );
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);
    await confirmDeletion(user);
    await screen.findByText(PARTIAL);

    await user.click(screen.getByRole("button", { name: "Permanently delete" }));

    await waitFor(() => expect(attempts).toBe(2));
    expect(await screen.findByText(PARTIAL)).toBeInTheDocument();
    expect(screen.queryByText(NOT_DELETED)).not.toBeInTheDocument();
  });

  it("does not take another page's 200 for a deletion", async () => {
    consents();
    server.use(rest.post(DELETE, (_req, res, ctx) => res(ctx.text("<html>Sign in</html>"))));
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);

    await confirmDeletion(user);

    expect(await screen.findByText(/couldn't confirm whether your account was deleted/)).toBeInTheDocument();
  });

  it("still leaves when signing out fails after a deletion", async () => {
    mockSignOut.mockRejectedValue(new Error("session already gone"));
    server.use(rest.post(DELETE, (_req, res, ctx) => res(ctx.json({ success: true, status: "completed" }))));
    const user = userEvent.setup();
    render(<PrivacySettingsPage />);

    await confirmDeletion(user);

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Deleting…" })).toBeDisabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
