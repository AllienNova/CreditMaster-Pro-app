/**
 * Accounts with a verified authenticator must complete a TOTP step before the
 * app treats them as signed in (the API answers 403 mfa_required at aal1).
 */
import { act } from "@testing-library/react-native";
import { useAuthStore } from "../authStore";

let mockAal = { currentLevel: "aal1", nextLevel: "aal2" };
let mockVerifyError: unknown = null;
let mockSignOuts = 0;

jest.mock("../../services/supabase", () => ({
  supabase: {
    auth: {
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: mockAal, error: null }),
        listFactors: async () => ({
          data: { totp: [{ id: "f1", status: "verified" }] },
          error: null,
        }),
        challengeAndVerify: async () => {
          if (!mockVerifyError) mockAal = { currentLevel: "aal2", nextLevel: "aal2" };
          return { error: mockVerifyError };
        },
      },
    },
  },
  signIn: async () => ({
    data: { user: { id: "u1", email: "a@x.com", user_metadata: {}, created_at: "2026-01-01" } },
    error: null,
  }),
  signUp: async () => ({}),
  signOut: async () => {
    mockSignOuts += 1;
  },
  getCurrentUser: async () => ({
    user: { id: "u1", email: "a@x.com", user_metadata: {}, created_at: "2026-01-01" },
    error: null,
  }),
}));

jest.mock("../../services/api/user", () => ({
  userProfileApi: {
    getProfile: async () => ({ success: true, data: { id: "u1", onboardingCompleted: true } }),
  },
}));

describe("auth store two-step verification", () => {
  beforeEach(() => {
    mockAal = { currentLevel: "aal1", nextLevel: "aal2" };
    mockVerifyError = null;
    mockSignOuts = 0;
    useAuthStore.setState({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,
      mfaPending: false,
    });
  });

  it("holds the sign-in at the code step instead of authenticating", async () => {
    let ok = true;
    await act(async () => {
      ok = await useAuthStore.getState().login("a@x.com", "pw");
    });
    expect(ok).toBe(false);
    expect(useAuthStore.getState().mfaPending).toBe(true);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it("signs in once the code verifies", async () => {
    await act(async () => {
      await useAuthStore.getState().login("a@x.com", "pw");
    });
    let ok = false;
    await act(async () => {
      ok = await useAuthStore.getState().verifyMfa("123456");
    });
    expect(ok).toBe(true);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().mfaPending).toBe(false);
  });

  it("stays at the code step on a wrong code", async () => {
    mockVerifyError = { message: "invalid" };
    await act(async () => {
      await useAuthStore.getState().login("a@x.com", "pw");
    });
    await act(async () => {
      await useAuthStore.getState().verifyMfa("000000");
    });
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().error).toMatch(/didn't work/);
  });

  it("does not resume a half-finished aal1 session on app start", async () => {
    await act(async () => {
      await useAuthStore.getState().initialize();
    });
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(mockSignOuts).toBe(1);
  });
});
