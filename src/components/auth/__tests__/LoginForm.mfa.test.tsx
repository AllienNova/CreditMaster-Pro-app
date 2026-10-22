import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// Recorders, not jest.fn(): the project config resets mock implementations.
const mockPushes: string[] = [];
let mockRedirectParam: string | null = null;
let mockAal = { currentLevel: "aal1", nextLevel: "aal1" };

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: (url: string) => mockPushes.push(url) }),
  useSearchParams: () => ({ get: () => mockRedirectParam }),
}));

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    signIn: async () => true,
    signOut: async () => undefined,
    loading: false,
    error: null,
  }),
}));

jest.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: mockAal, error: null }),
        listFactors: async () => ({
          data: { totp: [{ id: "factor-1", status: "verified" }] },
          error: null,
        }),
        challengeAndVerify: async () => ({ error: null }),
      },
      signInWithOAuth: async () => ({ error: null }),
      signOut: async () => ({ error: null }),
    },
  }),
}));

jest.mock("../PasskeyLoginButton", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("@/components/brand", () => ({ BrandMark: () => null }));

import LoginForm from "../LoginForm";

function signIn() {
  fireEvent.change(screen.getByLabelText(/email/i), {
    target: { value: "user@example.com" },
  });
  fireEvent.change(screen.getByLabelText(/^password/i), {
    target: { value: "hunter22!" },
  });
  fireEvent.submit(screen.getByLabelText(/email/i).closest("form")!);
}

describe("LoginForm", () => {
  beforeEach(() => {
    mockPushes.length = 0;
    mockRedirectParam = null;
    mockAal = { currentLevel: "aal1", nextLevel: "aal1" };
  });

  it("goes straight to the dashboard when no second factor is enrolled", async () => {
    render(<LoginForm />);
    signIn();
    await waitFor(() => expect(mockPushes).toEqual(["/dashboard"]));
  });

  it("asks for a TOTP code when the account requires aal2", async () => {
    mockAal = { currentLevel: "aal1", nextLevel: "aal2" };
    render(<LoginForm />);
    signIn();

    const code = await screen.findByLabelText("Verification code");
    expect(mockPushes).toEqual([]);

    fireEvent.change(code, { target: { value: "123456" } });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Verify" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    await waitFor(() => expect(mockPushes).toEqual(["/dashboard"]));
  });

  it("ignores an off-site ?redirect= target", async () => {
    mockRedirectParam = "https://evil.example/phish";
    render(<LoginForm />);
    signIn();
    await waitFor(() => expect(mockPushes).toEqual(["/dashboard"]));
  });

  it("honours a same-origin ?redirect= target", async () => {
    mockRedirectParam = "/disputes/new";
    render(<LoginForm />);
    signIn();
    await waitFor(() => expect(mockPushes).toEqual(["/disputes/new"]));
  });
});
