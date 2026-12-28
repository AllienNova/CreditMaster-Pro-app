import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { creditMonitoringService } from "@/lib/credit-monitoring/credit-monitoring-service";
import { withPermission } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";

/**
 * Any subset may be sent; what is left out keeps its stored value.
 * `alertPreferences` is one stored object, so it is sent whole.
 */
const SettingsSchema = z
  .object({
    experianEnabled: z.boolean(),
    equifaxEnabled: z.boolean(),
    transunionEnabled: z.boolean(),
    alertPreferences: z.object({
      scoreChanges: z.boolean(),
      newAccounts: z.boolean(),
      inquiries: z.boolean(),
      addressChanges: z.boolean(),
      fraudAlerts: z.boolean(),
      emailNotifications: z.boolean(),
      smsNotifications: z.boolean(),
    }),
    scoreChangeThreshold: z.number().int().min(1).max(100),
  })
  .partial()
  .refine((settings) => Object.keys(settings).length > 0, {
    message: "No settings to save",
  });

/**
 * GET /api/credit-monitoring/settings
 * Get monitoring settings
 */
export const GET = withPermission(
  "credit:read",
  async (_request: NextRequest, user: AuthedUser) => {
  try {
    const userId = user.id;

    const settings =
      await creditMonitoringService.getMonitoringSettings(userId);

    return NextResponse.json({
      success: true,
      data: settings,
    });
  } catch (_error) {
    // Error silently caught
    return NextResponse.json(
      { error: "Failed to fetch monitoring settings" },
      { status: 500 },
    );
  }
  },
);

/**
 * PUT /api/credit-monitoring/settings
 * Update monitoring settings
 */
export const PUT = withPermission(
  "credit:update_settings",
  async (request: NextRequest, user: AuthedUser) => {
  try {
    const userId = user.id;

    const parsed = SettingsSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 },
      );
    }

    const success = await creditMonitoringService.updateMonitoringSettings(
      userId,
      parsed.data,
    );

    if (!success) {
      return NextResponse.json(
        { error: "Failed to update monitoring settings" },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
    });
  } catch (_error) {
    // Error silently caught
    return NextResponse.json(
      { error: "Failed to update monitoring settings" },
      { status: 500 },
    );
  }
  },
);
