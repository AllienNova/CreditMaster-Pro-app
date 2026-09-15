import { z } from "zod";

// Only these fields may cross the adviser directory boundary. Contact details,
// account identifiers and credential documents remain in the service layer.
export const expertDirectoryEntrySchema = z.object({
  id: z.string().min(1),
  firstName: z.string(),
  lastName: z.string(),
  avatarUrl: z.string().nullable().optional(),
  headline: z.string(),
  bio: z.string(),
  firmName: z.string().nullable().optional(),
  certifications: z.array(
    z.object({
      name: z.string(),
      issuingBody: z.string(),
      isVerified: z.boolean(),
    }),
  ),
  specialties: z.array(z.object({ id: z.string(), name: z.string() })),
  yearsExperience: z.number().int().nonnegative(),
  hourlyRate: z.number().finite().min(0).max(999999999.99),
  currency: z.literal("USD"),
  offersFreeConsult: z.boolean(),
  freeConsultMinutes: z.number().int().nonnegative(),
  totalSessions: z.number().int().nonnegative(),
  averageRating: z.number().finite().min(0).max(5),
  reviewCount: z.number().int().nonnegative(),
  responseRate: z.number().finite().min(0).max(100),
});

export type ExpertDirectoryEntry = z.infer<typeof expertDirectoryEntrySchema>;

export const expertDirectoryResponseSchema = z
  .object({
    success: z.literal(true),
    data: z.object({
      experts: z.array(expertDirectoryEntrySchema),
      total: z.number().int().nonnegative(),
    }),
  })
  .refine(({ data }) => data.total === data.experts.length);

export interface ExpertDirectoryFilters {
  specialties?: string[];
  minRating?: number;
  maxRate?: number;
}

export function parseExpertDirectoryFilters(
  params: URLSearchParams,
): ExpertDirectoryFilters {
  const numberFilter = (name: string, max: number): number | undefined => {
    const values = params.getAll(name);
    if (values.length === 0) return undefined;
    if (
      values.length !== 1 ||
      !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(values[0])
    ) {
      throw new Error(`Invalid ${name}`);
    }
    const value = Number(values[0]);
    if (!Number.isFinite(value) || value > max)
      throw new Error(`Invalid ${name}`);
    return value;
  };
  const specialties = params.getAll("specialty");
  if (
    specialties.length > 12 ||
    specialties.some((id) => !/^[a-zA-Z0-9_-]{1,64}$/.test(id))
  ) {
    throw new Error("Invalid specialty");
  }
  return {
    specialties: specialties.length ? [...new Set(specialties)] : undefined,
    minRating: numberFilter("minRating", 5),
    maxRate: numberFilter("maxRate", 999999999.99),
  };
}
