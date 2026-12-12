/**
 * The name and address a letter is sent from: the user's own profile, as they
 * saved it in Settings → Profile. The database client is the external
 * boundary here and the only thing stood in for.
 */

const mockMaybeSingle = jest.fn();
const mockEq = jest.fn();
const mockSelect = jest.fn();
const mockFrom = jest.fn();
jest.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleClient: () => ({ from: mockFrom }),
}));

import { loadMailingIdentity } from "../mailing-identity";

const USER_ID = "7b1f4a52-0000-4000-8000-000000000001";

function profileRow(row: Record<string, unknown> | null, error: unknown = null) {
  mockMaybeSingle.mockResolvedValue({ data: row, error });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFrom.mockReturnValue({ select: mockSelect });
  mockSelect.mockReturnValue({ eq: mockEq });
  mockEq.mockReturnValue({ maybeSingle: mockMaybeSingle });
});

describe("loadMailingIdentity", () => {
  it("reads only the caller's own profile row", async () => {
    profileRow({ full_name: "Ada Lovelace", address: "12 Analytical Row" });

    await loadMailingIdentity(USER_ID);

    expect(mockFrom).toHaveBeenCalledWith("profiles");
    expect(mockSelect).toHaveBeenCalledWith("full_name, address");
    expect(mockEq).toHaveBeenCalledWith("id", USER_ID);
  });

  it("returns the name and address as saved, line breaks included", async () => {
    profileRow({
      full_name: "  Ada Q. Lovelace ",
      address: "12 Analytical Row\nApt 3\nLondon, KY 40741\n",
    });

    await expect(loadMailingIdentity(USER_ID)).resolves.toEqual({
      complete: true,
      identity: {
        fullName: "Ada Q. Lovelace",
        address: "12 Analytical Row\nApt 3\nLondon, KY 40741",
      },
    });
  });

  it("names a missing full name and borrows it from nowhere", async () => {
    profileRow({ full_name: null, address: "12 Analytical Row" });

    await expect(loadMailingIdentity(USER_ID)).resolves.toEqual({
      complete: false,
      missing: ["full_name"],
    });
  });

  it("counts an address of only spaces as missing", async () => {
    profileRow({ full_name: "Ada Lovelace", address: "  \n " });

    await expect(loadMailingIdentity(USER_ID)).resolves.toEqual({
      complete: false,
      missing: ["address"],
    });
  });

  it("names both when the profile row is absent", async () => {
    profileRow(null);

    await expect(loadMailingIdentity(USER_ID)).resolves.toEqual({
      complete: false,
      missing: ["full_name", "address"],
    });
  });

  it("fails when the profile cannot be read, rather than calling it incomplete", async () => {
    profileRow(null, { message: "connection refused" });

    await expect(loadMailingIdentity(USER_ID)).rejects.toThrow(
      /connection refused/,
    );
  });
});
