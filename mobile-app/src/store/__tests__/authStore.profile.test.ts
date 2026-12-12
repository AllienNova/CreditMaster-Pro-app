/**
 * The launch reads the signed-in user's profile from the server
 * (GET /api/profile) into the store, which is what every screen shows and
 * what the profile screen edits. A field the store drops is a field the user
 * can never see or keep: the mailing address every dispute and goodwill
 * letter carries as its return address (ADR-0019) was dropped until 2026-10-24.
 */
import { act } from "@testing-library/react-native";
import { useAuthStore, type ProfileUpdate } from "../authStore";
import type { User } from "../../types";

const mockUpdateProfile = jest.fn();

jest.mock("../../services/supabase", () => ({
  supabase: {
    auth: {
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: "aal1", nextLevel: "aal1" },
          error: null,
        }),
      },
    },
  },
  signIn: async () => ({}),
  signUp: async () => ({}),
  signOut: async () => undefined,
  getCurrentUser: async () => ({
    user: { id: "u1", email: "ada@example.com", user_metadata: {}, created_at: "2026-01-01" },
    error: null,
  }),
}));

jest.mock("../../services/api/user", () => ({
  userProfileApi: {
    updateProfile: (...a: unknown[]) => mockUpdateProfile(...a),
    getProfile: async () => ({
      success: true,
      data: {
        id: "u1",
        email: "ada@example.com",
        firstName: "Ada",
        lastName: "Lovelace",
        phone: "+15550100",
        address: "12 Analytical Row\nLondon, KY 40741",
        subscriptionTier: "free",
        onboardingCompleted: true,
        createdAt: "2026-01-01",
      },
    }),
  },
}));

it("keeps the name, phone and mailing address the server holds", async () => {
  useAuthStore.setState({ user: null, isAuthenticated: false });

  await act(async () => {
    await useAuthStore.getState().initialize();
  });

  expect(useAuthStore.getState().user).toEqual(
    expect.objectContaining({
      name: "Ada Lovelace",
      phone: "+15550100",
      address: "12 Analytical Row\nLondon, KY 40741",
    }),
  );
});

/**
 * A save sends only what it changes. It used to send every field, so a save
 * from a store that never read the phone or the address (the profile read
 * failed, and the store fell back to the session's user) sent them blank and
 * cleared them on the server.
 */
describe("updateProfile", () => {
  // The user the store falls back to when the profile cannot be read.
  const UNREAD: User = {
    id: "u1",
    email: "ada@example.com",
    name: "Ada Lovelace",
    subscription_tier: "free",
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
  };

  beforeEach(() => {
    mockUpdateProfile.mockReset();
    mockUpdateProfile.mockResolvedValue({ success: true, data: {} });
  });

  async function update(updates: ProfileUpdate) {
    await act(async () => {
      await useAuthStore.getState().updateProfile(updates);
    });
  }

  it("sends only what changed, so a field the app never read is not cleared", async () => {
    useAuthStore.setState({ user: UNREAD });

    await update({ name: "Ada Lovelace", phone: "", address: "1 New Street" });

    expect(mockUpdateProfile).toHaveBeenCalledWith({ address: "1 New Street" });
    expect(useAuthStore.getState().user?.address).toBe("1 New Street");
  });

  it("sends the name only when it changed", async () => {
    useAuthStore.setState({ user: { ...UNREAD, phone: "+15550100" } });

    await update({ name: "Ada King Lovelace", phone: "+15550100" });

    expect(mockUpdateProfile).toHaveBeenCalledWith({ firstName: "Ada", lastName: "King Lovelace" });
    expect(useAuthStore.getState().user?.name).toBe("Ada King Lovelace");
  });

  it("sends a phone the user changed", async () => {
    useAuthStore.setState({ user: { ...UNREAD, phone: "+15550100" } });

    await update({ name: "Ada Lovelace", phone: "+15550199" });

    expect(mockUpdateProfile).toHaveBeenCalledWith({ phone: "+15550199" });
    expect(useAuthStore.getState().user?.phone).toBe("+15550199");
  });

  it("keeps the stored profile and says so when the server refuses the save", async () => {
    mockUpdateProfile.mockResolvedValueOnce({ success: false });
    useAuthStore.setState({ user: UNREAD });

    await expect(useAuthStore.getState().updateProfile({ address: "1 New Street" })).rejects.toThrow(
      "Failed to update profile",
    );
    expect(useAuthStore.getState().user).toEqual(UNREAD);
  });

  it("saves a name given as first and last, as onboarding gives it", async () => {
    useAuthStore.setState({ user: { ...UNREAD, name: "" } });

    await update({ firstName: "Grace", lastName: "Hopper" });

    expect(mockUpdateProfile).toHaveBeenCalledWith({ firstName: "Grace", lastName: "Hopper" });
    expect(useAuthStore.getState().user?.name).toBe("Grace Hopper");
  });

  it("keeps what the server does not hold without asking it", async () => {
    useAuthStore.setState({ user: UNREAD });

    await update({ goals: ["build_credit"] });

    expect(mockUpdateProfile).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user?.goals).toEqual(["build_credit"]);
  });

  it("applies a save only to the user who made it", async () => {
    let answer!: (value: unknown) => void;
    mockUpdateProfile.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    useAuthStore.setState({ user: UNREAD });
    let saving!: Promise<void>;
    act(() => {
      saving = useAuthStore.getState().updateProfile({ address: "1 New Street" });
    });

    // Signed out, and another account signed in, while the save was on its way.
    const next: User = { ...UNREAD, id: "u2", name: "Grace Hopper" };
    useAuthStore.setState({ user: next });
    await act(async () => {
      answer({ success: true, data: {} });
      await saving;
    });

    expect(useAuthStore.getState().user).toEqual(next);
  });

  it("leaves a phone and an address it never read unread, after a save that did not send them", async () => {
    useAuthStore.setState({ user: UNREAD });

    // What the profile screen sends: every field it shows, blank when unread.
    await update({ name: "Ada King Lovelace", phone: "", address: "" });

    expect(mockUpdateProfile).toHaveBeenCalledWith({ firstName: "Ada", lastName: "King Lovelace" });
    const user = useAuthStore.getState().user;
    expect(user?.name).toBe("Ada King Lovelace");
    expect(user?.phone).toBeUndefined();
    expect(user?.address).toBeUndefined();
  });

  it.each([
    ["the first name", { firstName: "Augusta" }, { firstName: "Augusta", lastName: "Lovelace" }, "Augusta Lovelace"],
    ["the last name", { lastName: "Byron" }, { firstName: "Ada", lastName: "Byron" }, "Ada Byron"],
  ])("saves %s alone without blanking the other", async (_label, given, sent, name) => {
    useAuthStore.setState({ user: UNREAD });

    await update(given);

    expect(mockUpdateProfile).toHaveBeenCalledWith(sent);
    expect(useAuthStore.getState().user?.name).toBe(name);
  });

  it("sends no field that differs from the one held only by the space around it", async () => {
    useAuthStore.setState({ user: { ...UNREAD, phone: "+15550100", address: " 12 Main St " } });

    await update({ name: "Ada Lovelace", phone: "+15550199", address: "12 Main St" });

    expect(mockUpdateProfile).toHaveBeenCalledWith({ phone: "+15550199" });
  });

  it("keeps the first name onboarding gave when the full name did not change", async () => {
    useAuthStore.setState({ user: UNREAD });

    await update({ firstName: "Ada", lastName: "Lovelace" });

    expect(mockUpdateProfile).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toEqual(
      expect.objectContaining({ name: "Ada Lovelace", firstName: "Ada", lastName: "Lovelace" }),
    );
  });

  it("keeps the name and phone a profile read learned while a save that did not send them was on its way", async () => {
    let answer!: (value: unknown) => void;
    mockUpdateProfile.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    useAuthStore.setState({ user: UNREAD });
    let saving!: Promise<void>;
    act(() => {
      saving = useAuthStore
        .getState()
        .updateProfile({ name: "Ada Lovelace", phone: "", address: "1 New Street" });
    });

    // The profile read finished meanwhile: the name was changed on the web.
    useAuthStore.setState({ user: { ...UNREAD, name: "Ada Byron", phone: "+15550100" } });
    await act(async () => {
      answer({ success: true, data: {} });
      await saving;
    });

    expect(mockUpdateProfile).toHaveBeenCalledWith({ address: "1 New Street" });
    expect(useAuthStore.getState().user).toEqual(
      expect.objectContaining({ name: "Ada Byron", phone: "+15550100", address: "1 New Street" }),
    );
  });

  it("keeps what the store learned about the same user while the save was on its way", async () => {
    let answer!: (value: unknown) => void;
    mockUpdateProfile.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    useAuthStore.setState({ user: UNREAD });
    let saving!: Promise<void>;
    act(() => {
      saving = useAuthStore.getState().updateProfile({ address: "1 New Street" });
    });

    // The profile read finished meanwhile, for the same user.
    useAuthStore.setState({ user: { ...UNREAD, phone: "+15550100" } });
    await act(async () => {
      answer({ success: true, data: {} });
      await saving;
    });

    expect(useAuthStore.getState().user).toEqual(
      expect.objectContaining({ phone: "+15550100", address: "1 New Street" }),
    );
  });

  it("keeps the held first name when only the last name is given, whatever space the held name carries", async () => {
    useAuthStore.setState({ user: { ...UNREAD, name: " Ada  Lovelace " } });

    await update({ lastName: "Byron" });

    expect(mockUpdateProfile).toHaveBeenCalledWith({ firstName: "Ada", lastName: "Byron" });
    expect(useAuthStore.getState().user?.name).toBe("Ada Byron");
  });

  it("saves a name typed with runs of spaces as the server will hold it", async () => {
    useAuthStore.setState({ user: UNREAD });

    await update({ name: "Grace   Brewster  Hopper" });

    expect(mockUpdateProfile).toHaveBeenCalledWith({ firstName: "Grace", lastName: "Brewster Hopper" });
    expect(useAuthStore.getState().user?.name).toBe("Grace Brewster Hopper");
  });

  it.each([
    ["typed with runs of spaces", "Ada Lovelace", "Ada   Lovelace"],
    ["held with runs of spaces", " Ada  Lovelace ", "Ada Lovelace"],
  ])("sends nothing for a name %s that is otherwise the one held", async (_label, held, given) => {
    useAuthStore.setState({ user: { ...UNREAD, name: held } });

    await update({ name: given });

    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });

  // Letters are signed with the profile's name: a save that clears it makes
  // every letter after it a 422 until the name is given again.
  it.each([
    ["a name of spaces", { name: "   " }],
    ["empty name parts", { firstName: "", lastName: "" }],
  ])("refuses %s, sending nothing and keeping the held name", async (_label, updates: ProfileUpdate) => {
    useAuthStore.setState({ user: UNREAD });

    await expect(useAuthStore.getState().updateProfile(updates)).rejects.toThrow(
      "Enter your name: your letters are signed with it.",
    );
    expect(mockUpdateProfile).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toEqual(UNREAD);
  });
});

// Checked by tsc, which covers this file: updateProfile takes only what it
// sends or keeps on the device. The avatar is the server's and has its own
// upload, so passing it here would change the device and nothing else.
const avatarIsNotAProfileUpdate: ProfileUpdate = {
  // @ts-expect-error avatar_url is not a field updateProfile saves
  avatar_url: "https://cdn.example/avatar.png",
};
void avatarIsNotAProfileUpdate;
