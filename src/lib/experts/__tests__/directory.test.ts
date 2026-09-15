import {
  expertDirectoryEntrySchema,
  expertDirectoryResponseSchema,
  parseExpertDirectoryFilters,
} from "../directory";

const entry = {
  id: "expert-1",
  firstName: "Ada",
  lastName: "Nwosu",
  headline: "Financial planner",
  bio: "Retirement planning",
  certifications: [],
  specialties: [],
  yearsExperience: 12,
  hourlyRate: 180.5,
  currency: "USD",
  offersFreeConsult: false,
  freeConsultMinutes: 0,
  totalSessions: 0,
  averageRating: 0,
  reviewCount: 0,
  responseRate: 100,
};

describe("expert directory boundary", () => {
  it("removes private fields, including nested credential documents", () => {
    const parsed = expertDirectoryEntrySchema.parse({
      ...entry,
      email: "private@example.com",
      userId: "private-account",
      certifications: [
        {
          name: "CFP",
          issuingBody: "CFP Board",
          isVerified: true,
          documentUrl: "private-document",
          licenseNumber: "private-license",
        },
      ],
      specialties: [
        { id: "retirement", name: "Retirement", internalNotes: "private" },
      ],
    });
    expect(parsed).not.toHaveProperty("email");
    expect(parsed).not.toHaveProperty("userId");
    expect(parsed.certifications).toEqual([
      { name: "CFP", issuingBody: "CFP Board", isVerified: true },
    ]);
    expect(parsed.specialties).toEqual([
      { id: "retirement", name: "Retirement" },
    ]);
  });

  it.each([
    { hourlyRate: -1 },
    { hourlyRate: Infinity },
    { hourlyRate: "180" },
    { averageRating: 5.01 },
    { reviewCount: -1 },
    { yearsExperience: 1.5 },
    { responseRate: 101 },
    { currency: "EUR" },
    { specialties: null },
  ])("rejects malformed adviser fields: %j", (overrides) => {
    expect(
      expertDirectoryEntrySchema.safeParse({ ...entry, ...overrides }).success,
    ).toBe(false);
  });

  it.each([
    { success: false, data: { experts: [], total: 0 } },
    { success: true, data: { total: 0 } },
    { success: true, data: { experts: [entry], total: 0 } },
  ])("rejects inconsistent success envelopes: %j", (response) => {
    expect(expertDirectoryResponseSchema.safeParse(response).success).toBe(
      false,
    );
  });
});

describe("expert directory filters", () => {
  it("accepts zero, decimal money, and deduplicated specialties", () => {
    expect(
      parseExpertDirectoryFilters(
        new URLSearchParams(
          "minRating=0&maxRate=180.50&specialty=tax&specialty=retirement&specialty=tax",
        ),
      ),
    ).toEqual({
      minRating: 0,
      maxRate: 180.5,
      specialties: ["tax", "retirement"],
    });
  });

  it.each([
    "minRating=",
    "minRating=-1",
    "minRating=5.01",
    "minRating=NaN",
    "minRating=Infinity",
    "minRating=1e0",
    "minRating=+4",
    "minRating=04",
    "minRating=4.001",
    "minRating=1&minRating=2",
    "maxRate=-1",
    "maxRate=1000000000",
    "maxRate=10&maxRate=20",
    "specialty=",
    "specialty=tax%20planning",
    "specialty=" + "a".repeat(65),
    Array.from({ length: 13 }, (_, index) => `specialty=s${index}`).join("&"),
  ])("rejects invalid filters: %s", (query) => {
    expect(() =>
      parseExpertDirectoryFilters(new URLSearchParams(query)),
    ).toThrow();
  });
});
