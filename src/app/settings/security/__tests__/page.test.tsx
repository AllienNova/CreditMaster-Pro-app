import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import SecuritySettingsPage from "../page";

const mockSignOut = jest.fn();
const mockFactors = jest.fn();
const mockUser: { id: string; email?: string; user_metadata: object } = {
  id: "u1",
  email: "ada@example.com",
  user_metadata: { role: "admin" },
};
const mockRouter = { push: jest.fn() };

jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));
jest.mock("@/lib/auth/auth-service", () => ({
  authService: { getMFAFactors: () => mockFactors() },
}));
jest.mock("@/lib/auth/webauthn-service", () => ({
  webAuthnService: {
    isSupported: () => true,
    isPlatformAuthenticatorAvailable: async () => false,
  },
}));
jest.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: { access_token: "t" } } }),
      signOut: (options: unknown) => mockSignOut(options),
    },
  }),
}));

const CREDENTIALS = "http://localhost/api/auth/webauthn/credentials";
const BACKUP = "http://localhost/api/auth/backup-codes";

function serve(status = 200) {
  server.use(
    rest.get(CREDENTIALS, (_q, res, ctx) =>
      res(ctx.status(status), ctx.json({ credentials: [] })),
    ),
    rest.get(BACKUP, (_q, res, ctx) =>
      res(ctx.status(status), ctx.json({ remaining: 0 })),
    ),
  );
}

describe("Security settings", () => {
  beforeEach(() => {
    mockFactors.mockResolvedValue({ totp: [] });
  });

  it("leaves the h1 to the layout and shows no invented session or role", async () => {
    serve();
    const { container } = render(<SecuritySettingsPage />);
    await screen.findByText("Disabled");

    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent(/Current Session|Role|admin/);
    expect(
      screen.getByRole("link", { name: "Change your password" }),
    ).toHaveAttribute("href", "/auth/reset-password");
  });

  it("signs out other devices through Supabase and says when it failed", async () => {
    serve();
    mockSignOut
      .mockResolvedValueOnce({ error: new Error("no") })
      .mockResolvedValueOnce({ error: null });
    render(<SecuritySettingsPage />);
    const button = screen.getByRole("button", {
      name: "Sign out other devices",
    });

    fireEvent.click(button);
    expect(
      await screen.findByText(/Other devices were not signed out/),
    ).toBeInTheDocument();

    fireEvent.click(button);
    expect(
      await screen.findByText(/Other devices are signed out/),
    ).toBeInTheDocument();
    expect(mockSignOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("never reports a failed read as off, none or empty", async () => {
    serve(500);
    mockFactors.mockResolvedValue(null);
    render(<SecuritySettingsPage />);

    expect(await screen.findByText("Status unavailable")).toBeInTheDocument();
    expect(
      await screen.findByText(/could not load your passkeys/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/could not check how many backup codes/),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText("Disabled")).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByText(/No passkeys registered yet/),
    ).not.toBeInTheDocument();
  });

  it("treats thrown reads as failures too, then recovers on retry", async () => {
    server.use(
      rest.get(CREDENTIALS, (_q, res) => res.networkError("down")),
      rest.get(BACKUP, (_q, res) => res.networkError("down")),
    );
    mockFactors.mockRejectedValue(new Error("down"));
    render(<SecuritySettingsPage />);
    expect(await screen.findByText("Status unavailable")).toBeInTheDocument();
    expect(
      await screen.findByText(/could not load your passkeys/),
    ).toBeInTheDocument();

    mockFactors.mockResolvedValue({ totp: [{ id: "f-1" }] });
    fireEvent.click(screen.getAllByRole("button", { name: "Try again" })[1]);
    await waitFor(() =>
      expect(screen.queryByText("Status unavailable")).not.toBeInTheDocument(),
    );
    expect(await screen.findByText("Enabled")).toBeInTheDocument();
  });

  it("announces a passkey registration that could not start", async () => {
    serve();
    server.use(
      rest.post(
        "http://localhost/api/auth/webauthn/register",
        (_q, res, ctx) => res(ctx.status(500), ctx.json({ error: "Not now" })),
      ),
    );
    render(<SecuritySettingsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Add Passkey" }));
    fireEvent.click(screen.getByRole("button", { name: /security key/i }));
    expect(await screen.findByText("Not now")).toBeInTheDocument();
  });

  it("falls back when the account has no email, and shows a saved name", async () => {
    serve();
    const { email, user_metadata } = mockUser;
    mockUser.email = undefined;
    const { unmount } = render(<SecuritySettingsPage />);
    expect(await screen.findByText("Disabled")).toBeInTheDocument();
    unmount();

    mockUser.user_metadata = { full_name: "Ada Lovelace" };
    render(<SecuritySettingsPage />);
    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();
    Object.assign(mockUser, { email, user_metadata });
  });

  it("announces a removed passkey", async () => {
    serve();
    server.use(
      rest.get(CREDENTIALS, (_q, res, ctx) =>
        res(
          ctx.json({
            credentials: [
              {
                id: "c1",
                name: "Laptop",
                deviceType: "platform",
                createdAt: "2026-01-01T00:00:00Z",
                lastUsedAt: null,
              },
            ],
          }),
        ),
      ),
      rest.delete(CREDENTIALS, (_q, res, ctx) => res(ctx.json({}))),
      rest.delete(`${CREDENTIALS}/c1`, (_q, res, ctx) => res(ctx.json({}))),
    );
    jest.spyOn(window, "confirm").mockReturnValue(true);
    render(<SecuritySettingsPage />);
    fireEvent.click(
      await screen.findByRole("button", { name: /(remove|delete).*laptop|laptop.*(remove|delete)|^(remove|delete)$/i }),
    );
    await waitFor(() =>
      expect(screen.getAllByRole("status").length).toBeGreaterThan(0),
    );
    expect(await screen.findByText(/removed|deleted/i)).toBeInTheDocument();
  });
});
