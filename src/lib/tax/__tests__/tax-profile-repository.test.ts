import {
  fetchTaxProfile,
  mapDatabaseToProfile,
} from "../tax-profile-repository";
import { supabaseAdmin } from "@/lib/supabase/server";

jest.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: { from: jest.fn() },
}));

describe("fetchTaxProfile", () => {
  const answerWith = (result: { data: unknown; error: unknown }) => {
    const query = {
      select: () => query,
      eq: () => query,
      single: async () => result,
    };
    (supabaseAdmin.from as jest.Mock).mockReturnValue(query);
  };

  it("returns the stored profile", async () => {
    answerWith({ data: { user_id: "user-1", tax_year: 2026 }, error: null });
    const profile = await fetchTaxProfile("user-1", 2026);
    expect(profile?.taxYear).toBe(2026);
  });

  it("returns null when the user has no row for the year", async () => {
    answerWith({ data: null, error: { code: "PGRST116", message: "no rows" } });
    await expect(fetchTaxProfile("user-1", 2026)).resolves.toBeNull();
  });

  it("throws when the database fails, without repeating its message", async () => {
    answerWith({
      data: null,
      error: { code: "57014", message: "canceling statement: secret detail" },
    });
    await expect(fetchTaxProfile("user-1", 2026)).rejects.toThrow(
      /^Could not load the tax profile\.$/,
    );
  });
});

describe("mapDatabaseToProfile", () => {
  it("keeps the state on file", () => {
    const profile = mapDatabaseToProfile({ state_of_residence: "TX" });
    expect(profile.stateOfResidence).toBe("TX");
  });

  it("does not turn a missing state or income into a sample one", () => {
    const profile = mapDatabaseToProfile({});
    expect(profile.stateOfResidence).toBe("");
    expect(profile.grossIncome).toBe(0);
  });
});
