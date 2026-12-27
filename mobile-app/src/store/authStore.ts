import { create } from "zustand";
import { isAuthApiError, isAuthSessionMissingError } from "@supabase/supabase-js";
import {
  supabase,
  signIn,
  signUp,
  signOut,
  getCurrentUser,
} from "../services/supabase";
import type { User } from "../types";
import { userProfileApi } from "../services/api/user";
import type { UserProfile } from "../services/api/types";

/**
 * What a profile save takes: the name, phone and address the server holds,
 * and what the device keeps for itself (the name's parts, the date of birth,
 * goals). The avatar is the server's too, with its own upload.
 */
export type ProfileUpdate = Partial<
  Pick<User, "name" | "firstName" | "lastName" | "phone" | "address" | "dateOfBirth" | "goals">
>;

interface AuthState {
  user: User | null;
  /**
   * The launch's look for a saved session. "checking": the app draws nothing
   * (the splash is up). "ready": it knows, signed in or out, and from then on
   * the navigator stays mounted whatever the store does. "failed": it could
   * not tell (offline, a server error, no answer in time), which is not the
   * same as signed out: the app offers to try again.
   */
  sessionCheck: SessionCheck;
  /**
   * An auth request (sign-in, sign-up, a code, sign-out, the launch check) is
   * in flight. For the buttons that sent it: anything that unmounted the
   * navigator on it threw away the form, and the navigation after the request.
   */
  isLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;
  onboardingCompleted: boolean;
  /**
   * Password accepted but the account has a verified authenticator, so the
   * session is still aal1 and every protected API answers 403 mfa_required
   * until a TOTP code is verified.
   */
  mfaPending: boolean;

  // Actions
  initialize: () => Promise<void>;
  login: (email: string, password: string) => Promise<boolean>;
  verifyMfa: (code: string) => Promise<boolean>;
  cancelMfa: () => Promise<void>;
  register: (email: string, password: string, name: string) => Promise<boolean>;
  logout: () => Promise<void>;
  /** Leave a saved session the launch could not read, and offer sign-in. */
  abandonSavedSession: () => Promise<void>;
  clearError: () => void;
  updateProfile: (updates: ProfileUpdate) => Promise<void>;
  completeOnboarding: () => Promise<void>;
  setUser: (user: User | null) => void;
}

export type SessionCheck = "checking" | "ready" | "failed";

export type { AuthState };

/** What the launch learnt about a saved session. */
type SavedSession =
  | { kind: "signed-in"; user: User; onboardingCompleted: boolean }
  | { kind: "signed-out" }
  | { kind: "unknown"; error: string };

/**
 * Longer than a slow network needs, shorter than anyone waits at a splash.
 * (auth-js keeps retrying a token refresh for up to 30 s on network errors.)
 */
const SESSION_CHECK_DEADLINE_MS = 15_000;

/**
 * Does this failure prove there is no session to resume: none was saved, or
 * the server rejected it (a 4xx)? A network failure, a gateway's 502-504,
 * another 5xx, a timeout (408) or a rate limit (429) proves nothing: the saved
 * session may be fine.
 */
function provesSignedOut(error: unknown): boolean {
  if (isAuthSessionMissingError(error)) return true;
  if (!isAuthApiError(error) || error.status === 408 || error.status === 429) return false;
  return error.status >= 400 && error.status < 500;
}

const unknownSession = (error: unknown): SavedSession => ({
  kind: "unknown",
  error: error instanceof Error ? error.message : "Couldn't check your sign-in",
});

/**
 * Report a failed profile read instead of swallowing it.
 *
 * The read now goes through GET /api/profile (withAuth, service-role behind
 * the server) rather than querying public.profiles from the client. It had to:
 * the `authenticated` role has no grant on that table, so every direct read
 * returned
 *
 *   {"code":"42501","message":"permission denied for table profiles"}
 *
 * and onboarding state was never actually read. Verified on an iOS simulator —
 * a user whose row said onboarding_completed = false was sent straight to the
 * tabs, because the error branch assumed completion.
 *
 * The branch is still there, for genuinely transient failures, but it is no
 * longer permanently taken.
 */
/**
 * Map the API's UserProfile onto the store's User.
 *
 * The two shapes differ — the API splits the name into firstName/lastName and
 * carries subscriptionTier, the store keeps a single `name` and
 * subscription_tier — so this is a translation, not a cast. Returns null when
 * the read failed, and the caller falls back to what the auth session already
 * knows rather than rendering blanks.
 */
function toStoreUser(
  profile: UserProfile | undefined,
  fallback: Pick<User, "id" | "email" | "name" | "created_at" | "updated_at">,
): User | null {
  if (!profile) return null;
  const name = [profile.firstName, profile.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  return {
    id: profile.id || fallback.id,
    email: profile.email || fallback.email,
    name: name || fallback.name,
    phone: profile.phone,
    address: profile.address,
    avatar_url: profile.avatarUrl,
    subscription_tier:
      (profile.subscriptionTier as User["subscription_tier"]) ?? "free",
    onboarding_completed: profile.onboardingCompleted,
    created_at: profile.createdAt || fallback.created_at,
    updated_at: fallback.updated_at,
  };
}

type ProfilePatch = Parameters<typeof userProfileApi.updateProfile>[0];

const NAME_REQUIRED = "Enter your name: your letters are signed with it.";

/** A name's words: "  Ada  Lovelace " is Ada, Lovelace. */
function nameWords(name: string): string[] {
  return name.split(/\s+/).filter(Boolean);
}

/**
 * The full name an update gives, whole or in parts, a part it leaves out
 * keeping the one held; one space between words, as the server will hold it
 * once the parts are joined.
 */
function nameOf(current: User, updates: ProfileUpdate): string | undefined {
  if (updates.name !== undefined) return nameWords(updates.name).join(" ");
  if (updates.firstName === undefined && updates.lastName === undefined) return undefined;
  const [heldFirst = "", ...heldRest] = nameWords(current.name);
  const first = updates.firstName ?? heldFirst;
  const last = updates.lastName ?? heldRest.join(" ");
  return nameWords(`${first} ${last}`).join(" ");
}

/** A value the update gives that differs, space aside, from the one held; one never read counts as empty. */
function differs(given: string | undefined, held: string | undefined): given is string {
  return given !== undefined && given.trim() !== (held ?? "").trim();
}

/**
 * What an update changes on the server: only the fields that differ from what
 * the app holds, a field it never read counting as empty. A save from a store
 * that fell back to the session's user then clears nothing the user left alone.
 */
function profileChanges(current: User, updates: ProfileUpdate, name: string | undefined): ProfilePatch {
  const changes: ProfilePatch = {};
  if (differs(name, nameWords(current.name).join(" "))) {
    const [firstName, ...rest] = nameWords(name);
    changes.firstName = firstName;
    changes.lastName = rest.join(" ");
  }
  if (differs(updates.phone, current.phone)) changes.phone = updates.phone;
  if (differs(updates.address, current.address)) changes.address = updates.address;
  return changes;
}

/** What the server holds of a profile, kept in the store only as a save sent it. */
const SAVED_FIELDS: ReadonlySet<string> = new Set(["name", "phone", "address"]);

/**
 * The user as a save leaves them. The name, phone and address change only as
 * sent: a field the app never read stays unread, and one a profile read
 * learned while the save was on its way is kept. Everything else the update
 * gives is the device's own (goals, the date of birth, the name's parts) and
 * is kept as given.
 */
function savedUser(latest: User, updates: ProfileUpdate, changes: ProfilePatch, name: string | undefined): User {
  const deviceOnly = Object.fromEntries(
    Object.entries(updates).filter(([field]) => !SAVED_FIELDS.has(field)),
  ) as Partial<User>;
  return {
    ...latest,
    ...deviceOnly,
    ...(changes.firstName !== undefined && name !== undefined
      ? { name, firstName: changes.firstName, lastName: changes.lastName }
      : {}),
    ...(changes.phone === undefined ? {} : { phone: changes.phone }),
    ...(changes.address === undefined ? {} : { address: changes.address }),
  };
}

function reportProfileReadFailure(where: string, error: unknown): void {
  if (!__DEV__) return;
  const code = (error as { code?: string } | null)?.code;
  console.warn(
    `[authStore] ${where}: profiles read failed (${code ?? "unknown"}). ` +
      "Onboarding state is unknown and is being assumed complete.",
  );
}

/** True when the account has a verified factor and this session is still aal1. */
async function needsMfaStepUp(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    return Boolean(data && data.nextLevel === "aal2" && data.currentLevel !== "aal2");
  } catch {
    return false;
  }
}

/** Reads the saved session. Never throws: what it cannot tell is "unknown". */
async function readSavedSession(): Promise<SavedSession> {
  try {
    const { user, error } = await getCurrentUser();
    if (error) return provesSignedOut(error) ? { kind: "signed-out" } : unknownSession(error);
    if (!user) return { kind: "signed-out" };

    if (await needsMfaStepUp()) {
      // A session left at aal1 (app closed at the code step) cannot call
      // any protected API. Start again from the password screen.
      await signOut();
      return { kind: "signed-out" };
    }

    // Server-side, because the client cannot read public.profiles.
    const res = await userProfileApi.getProfile();
    const profile = toStoreUser(res.data, {
      id: user.id,
      email: user.email || "",
      name: user.user_metadata?.name || "",
      created_at: user.created_at,
      updated_at: user.updated_at || user.created_at,
    });
    const profileError = res.success ? null : (res.error ?? true);
    if (profileError) reportProfileReadFailure("initialize", profileError);

    return {
      kind: "signed-in",
      user: profile || {
        id: user.id,
        email: user.email || "",
        name: user.user_metadata?.name || "",
        subscription_tier: "free",
        created_at: user.created_at,
        updated_at: user.updated_at || user.created_at,
      },
      // Read from the server, which is the only place that can read it.
      // The flag used to reset to false on every cold start because it was
      // never hydrated at all, and app/index.tsx then sent a signed-in
      // user to the onboarding carousel — whose button goes to LOGIN.
      //
      // A FAILED read is still not the same as "has not onboarded":
      // treating a transport error as false marches an established user
      // back through the four-screen wizard on every network blip, and the
      // read is retried on the next launch, so assuming completion is the
      // recoverable wrong answer.
      onboardingCompleted: profileError ? true : Boolean(res.data?.onboardingCompleted),
    };
  } catch (error) {
    return unknownSession(error);
  }
}

let sessionChecks = 0;

/** The read, or "unknown" when it has not answered by the deadline. */
async function withDeadline(read: Promise<SavedSession>): Promise<SavedSession> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<SavedSession>((done) => {
    timer = setTimeout(
      () => done({ kind: "unknown", error: "The sign-in check took too long" }),
      SESSION_CHECK_DEADLINE_MS,
    );
  });
  try {
    return await Promise.race([read, late]);
  } finally {
    clearTimeout(timer);
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  sessionCheck: "checking",
  isLoading: true,
  isAuthenticated: false,
  error: null,
  onboardingCompleted: false,
  mfaPending: false,

  setUser: (user) => set({ user, isAuthenticated: !!user }),

  initialize: async () => {
    const check = ++sessionChecks;
    set({ isLoading: true });
    const saved = await withDeadline(readSavedSession());
    // A retry started since: its answer is the one to keep.
    if (check !== sessionChecks) return;
    if (saved.kind === "unknown") {
      set({
        sessionCheck: "failed",
        user: null,
        isAuthenticated: false,
        isLoading: false,
        error: saved.error,
      });
      return;
    }
    if (saved.kind === "signed-out") {
      set({ sessionCheck: "ready", user: null, isAuthenticated: false, isLoading: false, error: null });
      return;
    }
    set({
      sessionCheck: "ready",
      user: saved.user,
      isAuthenticated: true,
      isLoading: false,
      error: null,
      onboardingCompleted: saved.onboardingCompleted,
    });
  },

  login: async (email: string, password: string) => {
    set({ isLoading: true, error: null });
    try {
      const { data, error } = await signIn(email, password);
      if (error) throw error;

      if (data.user && (await needsMfaStepUp())) {
        set({ isLoading: false, mfaPending: true });
        return false;
      }

      if (data.user) {
        const res = await userProfileApi.getProfile();
        const profile = toStoreUser(res.data, {
          id: data.user.id,
          email: data.user.email || "",
          name: data.user.user_metadata?.name || "",
          created_at: data.user.created_at,
          updated_at: data.user.updated_at || data.user.created_at,
        });
        const profileError = res.success ? null : (res.error ?? true);

        set({
          user: (profile as User) || {
            id: data.user.id,
            email: data.user.email || "",
            name: data.user.user_metadata?.name || "",
            subscription_tier: "free",
            created_at: data.user.created_at,
            updated_at: data.user.updated_at || data.user.created_at,
          },
          isAuthenticated: true,
          isLoading: false,
          // Same rule as initialize: an unreadable profile must not replay
          // the wizard for someone who already finished it.
          onboardingCompleted: profileError
            ? true
            : Boolean(res.data?.onboardingCompleted),
        });
        if (profileError) reportProfileReadFailure("login", profileError);
        return true;
      }
      return false;
    } catch (error) {
      set({
        isLoading: false,
        error: error instanceof Error ? error.message : "Login failed",
      });
      return false;
    }
  },

  verifyMfa: async (code: string) => {
    set({ isLoading: true, error: null });
    try {
      const { data: factors, error: listError } =
        await supabase.auth.mfa.listFactors();
      const totp = factors?.totp?.find((f) => f.status === "verified");
      if (listError || !totp) throw new Error("No authenticator found for this account.");

      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: totp.id,
        code,
      });
      if (error) throw new Error("That code didn't work. Try again.");

      set({ mfaPending: false });
      // Session is now aal2: load the profile exactly as a normal start does.
      await get().initialize();
      return get().isAuthenticated;
    } catch (error) {
      set({
        isLoading: false,
        error: error instanceof Error ? error.message : "Verification failed",
      });
      return false;
    }
  },

  cancelMfa: async () => {
    await signOut();
    set({ mfaPending: false, isLoading: false, error: null });
  },

  register: async (email: string, password: string, name: string) => {
    set({ isLoading: true, error: null });
    try {
      const { data, error } = await signUp(email, password, name);
      if (error) throw error;

      if (data.user) {
        // No profile insert here. It returned 42501 — the `authenticated`
        // role has no grant on public.profiles — so it never wrote anything,
        // and the row is created server-side on signup regardless (verified:
        // a user created purely through the auth admin API already had one).
        set({
          user: {
            id: data.user.id,
            email,
            name,
            subscription_tier: "free",
            created_at: data.user.created_at,
            updated_at: data.user.created_at,
          },
          isAuthenticated: true,
          isLoading: false,
          // A brand-new account has no profile, no goals and no linked
          // institutions — exactly what the setup wizard collects.
          onboardingCompleted: false,
        });
        return true;
      }
      return false;
    } catch (error) {
      set({
        isLoading: false,
        error: error instanceof Error ? error.message : "Registration failed",
      });
      return false;
    }
  },

  logout: async () => {
    set({ isLoading: true });
    await signOut();
    // onboardingCompleted is per-USER state. Leaving it set carries one
    // account's answer into the next sign-in attempt.
    set({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      onboardingCompleted: false,
      mfaPending: false,
    });
  },

  abandonSavedSession: async () => {
    set({ isLoading: true });
    // Clearing it can fail for the reason it could not be read. Signing in
    // replaces it either way, so the user is let through.
    try {
      await signOut();
    } catch (error) {
      if (__DEV__) console.warn("The saved session could not be cleared", error);
    }
    set({
      sessionCheck: "ready",
      user: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,
      onboardingCompleted: false,
      mfaPending: false,
    });
  },

  clearError: () => set({ error: null }),

  updateProfile: async (updates: ProfileUpdate) => {
    const currentUser = useAuthStore.getState().user;
    if (!currentUser) return;

    const name = nameOf(currentUser, updates);
    // Every letter is signed with the profile's name (ADR-0019): a save that
    // cleared it would make each letter after it a 422 until it was given again.
    if (name === "") throw new Error(NAME_REQUIRED);
    const changes = profileChanges(currentUser, updates, name);
    try {
      // PATCH /api/profile (withAuth). Writing the table from here failed with
      // 42501 and threw away the user's edit in silence.
      if (Object.keys(changes).length > 0) {
        const res = await userProfileApi.updateProfile(changes);
        if (!res.success) {
          throw new Error(res.error?.message ?? "Failed to update profile");
        }
      }

      // A save that lands after a sign-out, or after another account signed
      // in, belongs to no one now signed in.
      const latest = useAuthStore.getState().user;
      if (latest?.id !== currentUser.id) return;
      set({ user: savedUser(latest, updates, changes, name) });
    } catch (error) {
      if (__DEV__) console.error("Failed to update profile:", error);
      throw error;
    }
  },

  completeOnboarding: async () => {
    const currentUser = useAuthStore.getState().user;
    if (!currentUser) return;

    try {
      // POST /api/onboarding/complete (withAuth) -> complete_onboarding(),
      // which moves onboarding_progress and profiles together. Writing the
      // column from here returned 42501, so the wizard could never record that
      // it had run.
      const res = await userProfileApi.completeOnboarding();
      if (!res.success) {
        throw new Error(res.error?.message ?? "Failed to complete onboarding");
      }

      // Only after the write succeeds. Setting it optimistically would let a
      // failed write leave the app believing onboarding is done, and the
      // wizard is the only thing that ever sets the column.
      set({ onboardingCompleted: true });
    } catch (error) {
      if (__DEV__) console.error("Failed to complete onboarding:", error);
      throw error;
    }
  },
}));
