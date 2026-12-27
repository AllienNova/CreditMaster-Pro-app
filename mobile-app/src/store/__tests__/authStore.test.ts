/**
 * Fynvita Auth Store Unit Tests
 */

import { act } from "@testing-library/react-native";
import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
} from "@supabase/supabase-js";
import { useAuthStore } from "../authStore";

// Mock Supabase services
jest.mock("../../services/supabase", () => ({
  supabase: {
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null }),
    })),
  },
  signIn: jest.fn(),
  signUp: jest.fn(),
  signOut: jest.fn(),
  getCurrentUser: jest.fn(),
}));

const {
  signIn,
  signUp,
  signOut,
  getCurrentUser,
  supabase,
} = require("../../services/supabase");

describe("Auth Store", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset store state
    useAuthStore.setState({
      user: null,
      isLoading: false,
      isAuthenticated: false,
      error: null,
    });
  });

  describe("Initial State", () => {
    it("should have correct initial state", () => {
      const state = useAuthStore.getState();
      expect(state.user).toBeNull();
      expect(state.isAuthenticated).toBe(false);
      expect(state.error).toBeNull();
    });

    // The root draws nothing until this is set, so a fresh store must not
    // claim the launch has already looked for a saved session.
    it("has not checked for a saved session before the launch does", () => {
      jest.isolateModules(() => {
        const { useAuthStore: fresh } = require("../authStore");
        expect(fresh.getState().sessionCheck).toBe("checking");
      });
    });
  });

  describe("the launch's session check", () => {
    const check = () => useAuthStore.getState();
    const launch = () =>
      act(async () => {
        await useAuthStore.getState().initialize();
      });

    beforeEach(() => {
      useAuthStore.setState({ sessionCheck: "checking", isLoading: true });
    });

    it.each([
      ["finds no session", { user: null, error: null }],
      ["is told there is no session", { user: null, error: new AuthSessionMissingError() }],
      ["is refused by the server", { user: null, error: new AuthApiError("invalid JWT", 401, "bad_jwt") }],
      ["finds the account gone", { user: null, error: new AuthApiError("User not found", 404, "user_not_found") }],
    ])("is ready, signed out, when it %s", async (_when, answer) => {
      getCurrentUser.mockResolvedValueOnce(answer);

      await launch();

      expect(check()).toMatchObject({
        sessionCheck: "ready",
        user: null,
        isAuthenticated: false,
        isLoading: false,
        error: null,
      });
    });

    it.each([
      ["the network is down", { user: null, error: new AuthRetryableFetchError("Network request failed", 0) }],
      ["a gateway answers 503", { user: null, error: new AuthRetryableFetchError("Service Unavailable", 503) }],
      ["the server fails", { user: null, error: new AuthApiError("Internal error", 500, undefined) }],
      ["the server is rate limiting", { user: null, error: new AuthApiError("Too many requests", 429, "over_request_rate_limit") }],
    ])("fails, rather than calling it signed out, when %s", async (_when, answer) => {
      getCurrentUser.mockResolvedValueOnce(answer);

      await launch();

      expect(check()).toMatchObject({
        sessionCheck: "failed",
        user: null,
        isAuthenticated: false,
        isLoading: false,
        error: answer.error.message,
      });
    });

    // Without a way out, a saved session that can never be read (a restored
    // device's keychain) kept its owner on "Try again" for good.
    it.each([
      ["clears", () => signOut.mockResolvedValueOnce({ error: null })],
      ["cannot be cleared", () => signOut.mockRejectedValueOnce(new Error("keychain"))],
    ])("lets the user sign in again when the unreadable session %s", async (_when, arrange) => {
      getCurrentUser.mockRejectedValueOnce(new Error("keychain"));
      await launch();
      arrange();

      await act(async () => {
        await useAuthStore.getState().abandonSavedSession();
      });

      expect(signOut).toHaveBeenCalledTimes(1);
      expect(check()).toMatchObject({
        sessionCheck: "ready",
        user: null,
        isAuthenticated: false,
        isLoading: false,
        error: null,
      });
    });

    it("fails when the read throws", async () => {
      getCurrentUser.mockRejectedValueOnce(new Error("network down"));

      await launch();

      expect(check()).toMatchObject({
        sessionCheck: "failed",
        user: null,
        isAuthenticated: false,
        isLoading: false,
        error: "network down",
      });
    });

    describe("with no answer", () => {
      beforeEach(() => jest.useFakeTimers());
      afterEach(() => jest.useRealTimers());

      it("fails at the deadline instead of holding the splash for ever, and ignores a late answer", async () => {
        let answer: (value: unknown) => void = () => undefined;
        getCurrentUser.mockReturnValueOnce(new Promise((done) => { answer = done; }));

        let launched: Promise<void> = Promise.resolve();
        act(() => { launched = useAuthStore.getState().initialize(); });
        await act(async () => {
          jest.advanceTimersByTime(14_999);
        });
        expect(check().sessionCheck).toBe("checking");
        await act(async () => {
          jest.advanceTimersByTime(1);
          await launched;
        });
        expect(check()).toMatchObject({ sessionCheck: "failed", isLoading: false });

        await act(async () => {
          answer({ user: null, error: null });
        });
        expect(check().sessionCheck).toBe("failed");
      });
    });

    it("is ready once a retry gets an answer", async () => {
      getCurrentUser.mockResolvedValueOnce({ user: null, error: new AuthRetryableFetchError("offline", 0) });
      await launch();
      getCurrentUser.mockResolvedValueOnce({ user: null, error: null });

      await launch();

      expect(check()).toMatchObject({ sessionCheck: "ready", error: null, isLoading: false });
    });

    it("keeps the newer check's answer when an older one answers last", async () => {
      let older: (value: unknown) => void = () => undefined;
      getCurrentUser
        .mockReturnValueOnce(new Promise((done) => { older = done; }))
        .mockResolvedValueOnce({ user: null, error: null });
      let first: Promise<void> = Promise.resolve();
      act(() => { first = useAuthStore.getState().initialize(); });
      await launch();

      await act(async () => {
        older({ user: null, error: new AuthRetryableFetchError("offline", 0) });
        await first;
      });

      expect(check().sessionCheck).toBe("ready");
    });
  });

  describe("initialize", () => {
    it("should initialize with existing user", async () => {
      const mockUser = {
        id: "user-123",
        email: "test@example.com",
        user_metadata: { name: "Test User" },
        created_at: "2024-01-01",
      };

      getCurrentUser.mockResolvedValueOnce({ user: mockUser, error: null });
      supabase.from.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({
          data: {
            id: "user-123",
            email: "test@example.com",
            name: "Test User",
            subscription_tier: "premium",
          },
        }),
      });

      await act(async () => {
        await useAuthStore.getState().initialize();
      });

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.user?.email).toBe("test@example.com");
      expect(state.isLoading).toBe(false);
    });

    it("should handle no user", async () => {
      getCurrentUser.mockResolvedValueOnce({ user: null, error: null });

      await act(async () => {
        await useAuthStore.getState().initialize();
      });

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.user).toBeNull();
    });

    it("should handle initialization error", async () => {
      getCurrentUser.mockResolvedValueOnce({
        user: null,
        error: new Error("Auth error"),
      });

      await act(async () => {
        await useAuthStore.getState().initialize();
      });

      const state = useAuthStore.getState();
      expect(state.error).toBe("Auth error");
      expect(state.isAuthenticated).toBe(false);
      expect(state.sessionCheck).toBe("failed");
    });

    // FND-064 regression: __DEV__ auth bypass must not exist.
    // initialize() must always call getCurrentUser (real Supabase path),
    // never short-circuit with a hardcoded seedUser.
    it("always calls getCurrentUser — no hardcoded bypass (FND-064)", async () => {
      getCurrentUser.mockResolvedValueOnce({ user: null, error: null });

      await act(async () => {
        await useAuthStore.getState().initialize();
      });

      // Supabase path was reached: getCurrentUser called exactly once
      expect(getCurrentUser).toHaveBeenCalledTimes(1);

      const state = useAuthStore.getState();
      // No hardcoded seed user leaked into auth state
      expect(state.isAuthenticated).toBe(false);
      expect(state.user).toBeNull();
      expect(state.user?.email).not.toBe("marcus.johnson@gmail.com");
    });

    it("never sets seedUser id when no real session exists (FND-064)", async () => {
      getCurrentUser.mockResolvedValueOnce({ user: null, error: null });

      await act(async () => {
        await useAuthStore.getState().initialize();
      });

      expect(useAuthStore.getState().user?.id).not.toBe("dev-user-001");
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });
  });

  describe("login", () => {
    it("should login successfully", async () => {
      const mockUser = {
        id: "user-123",
        email: "test@example.com",
        user_metadata: { name: "Test User" },
        created_at: "2024-01-01",
      };

      signIn.mockResolvedValueOnce({ data: { user: mockUser }, error: null });
      supabase.from.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: null }),
      });

      let result;
      await act(async () => {
        result = await useAuthStore
          .getState()
          .login("test@example.com", "password123");
      });

      expect(result).toBe(true);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    });

    it("should handle login error", async () => {
      signIn.mockResolvedValueOnce({
        data: {},
        error: new Error("Invalid credentials"),
      });

      let result;
      await act(async () => {
        result = await useAuthStore
          .getState()
          .login("test@example.com", "wrong");
      });

      expect(result).toBe(false);
      expect(useAuthStore.getState().error).toBe("Invalid credentials");
    });
  });

  describe("register", () => {
    it("should register successfully", async () => {
      const mockUser = {
        id: "new-user-123",
        email: "new@example.com",
        created_at: "2024-01-01",
      };

      signUp.mockResolvedValueOnce({ data: { user: mockUser }, error: null });
      supabase.from.mockReturnValue({
        insert: jest.fn().mockResolvedValue({ error: null }),
      });

      let result;
      await act(async () => {
        result = await useAuthStore
          .getState()
          .register("new@example.com", "password123", "New User");
      });

      expect(result).toBe(true);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().user?.name).toBe("New User");
    });
  });

  describe("logout", () => {
    it("should logout successfully", async () => {
      useAuthStore.setState({
        user: {
          id: "1",
          email: "test@example.com",
          name: "Test User",
          subscription_tier: "free" as const,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        isAuthenticated: true,
      });

      signOut.mockResolvedValueOnce();

      await act(async () => {
        await useAuthStore.getState().logout();
      });

      const state = useAuthStore.getState();
      expect(state.user).toBeNull();
      expect(state.isAuthenticated).toBe(false);
    });
  });

  describe("clearError", () => {
    it("should clear error", () => {
      useAuthStore.setState({ error: "Some error" });
      useAuthStore.getState().clearError();
      expect(useAuthStore.getState().error).toBeNull();
    });
  });
});
