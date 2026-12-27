/**
 * What deleteUserData reports at each stage of an erasure.
 *
 * The cascade (one transaction) commits before the Auth user is deleted. When
 * that second step failed, this used to report "failed", the same word as a
 * cascade that rolled back, and both apps then told the user nothing was
 * removed while every row of their data was gone.
 */

import { GDPRComplianceService, type DbClient } from "../gdpr-ccpa";

jest.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: { from: jest.fn(), rpc: jest.fn(), auth: { admin: { deleteUser: jest.fn() } } },
}));

function db({ cascade, signIn }: { cascade: string | null; signIn: string | null }): DbClient {
  return {
    from: jest.fn(),
    rpc: jest.fn().mockResolvedValue({ error: cascade ? { message: cascade } : null }),
    auth: {
      admin: {
        deleteUser: jest
          .fn()
          .mockResolvedValue({ error: signIn ? { message: signIn } : null }),
      },
    },
  } as unknown as DbClient;
}

describe("deleteUserData outcome", () => {
  it("is completed when the data and the sign-in are both deleted", async () => {
    const result = await new GDPRComplianceService(db({ cascade: null, signIn: null })).deleteUserData("u1");

    expect(result.status).toBe("completed");
    expect(result.completionDate).toBeInstanceOf(Date);
  });

  it("is partial, not failed, when the data is erased but the sign-in is not", async () => {
    const client = db({ cascade: null, signIn: "upstream timeout" });

    const result = await new GDPRComplianceService(client).deleteUserData("u1");

    expect(result.status).toBe("partial");
    expect(result.error).toBe("Auth user delete failed: upstream timeout");
    expect(result.completionDate).toBeUndefined();
  });

  it("is failed when the cascade rolls back, and leaves the sign-in alone", async () => {
    const client = db({ cascade: "constraint violation", signIn: null });

    const result = await new GDPRComplianceService(client).deleteUserData("u1");

    expect(result.status).toBe("failed");
    expect(client.auth.admin.deleteUser).not.toHaveBeenCalled();
  });
});
