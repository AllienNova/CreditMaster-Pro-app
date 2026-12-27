/**
 * @jest-environment node
 */

/**
 * AuthService.signUp creates the account and nothing else. The profile comes
 * from the handle_new_user trigger, in the same transaction as the auth user,
 * so a sign-up cannot leave an account without a profile (FND-009); clients
 * cannot write profiles at all (20261022000260, tested in
 * supabase/tests/profiles_server_writes_test.sql). signUp used to insert the
 * profile itself, which conflicted with the trigger's row, and its rollback
 * then deleted the account it had just created.
 */

const mockSignUp = jest.fn();
const mockFrom = jest.fn();

jest.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { signUp: mockSignUp },
    from: mockFrom,
  }),
}));

import { authService } from "../auth-service";

const VALID_SIGNUP = {
  name: "Jane Tester",
  email: "jane@example.com",
  password: "Str0ng-Passw0rd!",
};

describe("AuthService.signUp", () => {
  it("creates the account and leaves the profile to the database", async () => {
    mockSignUp.mockResolvedValue({
      data: { user: { id: "user-1" }, session: { access_token: "tok" } },
      error: null,
    });

    const result = await authService.signUp(VALID_SIGNUP);

    expect(result).toEqual(
      expect.objectContaining({
        success: true,
        token: "tok",
        user: expect.objectContaining({ id: "user-1", email: "jane@example.com", name: "Jane Tester" }),
      }),
    );
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("sends the name as sign-up metadata, which the profile is named from", async () => {
    mockSignUp.mockResolvedValue({
      data: { user: { id: "user-2" }, session: null },
      error: null,
    });

    await authService.signUp(VALID_SIGNUP);

    expect(mockSignUp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "jane@example.com",
        options: expect.objectContaining({ data: { name: "Jane Tester" } }),
      }),
    );
  });

  it("returns the error when sign-up fails", async () => {
    mockSignUp.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: "User already registered" },
    });

    const result = await authService.signUp(VALID_SIGNUP);

    expect(result).toEqual({ success: false, error: "User already registered" });
  });

  it("fails when sign-up returns no user", async () => {
    mockSignUp.mockResolvedValue({ data: { user: null, session: null }, error: null });

    const result = await authService.signUp(VALID_SIGNUP);

    expect(result).toEqual({ success: false, error: "Failed to create user" });
  });
});
