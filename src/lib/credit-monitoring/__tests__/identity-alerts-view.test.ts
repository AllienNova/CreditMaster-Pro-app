/**
 * Tests for the identity-alerts boundary adapter.
 *
 * The behaviour that matters most here is the distinction between three empty
 * lists: "you have no alerts", "your plan does not include monitoring", and
 * "the request failed". The screen renders a reassuring absence for the first
 * and must not do so for the other two — this is a screen about identity
 * theft, and a false all-clear is the expensive failure.
 */

import {
  fetchIdentityAlerts,
  IDENTITY_ALERT_TYPES,
  toIdentityAlertViews,
} from "../identity-alerts-view";

const serverAlert = (over: Record<string, unknown> = {}) => ({
  id: "alert-1",
  type: "fraud_alert",
  bureau: "experian",
  title: "Possible fraudulent application",
  message: "A credit application was submitted that you did not recognise.",
  severity: "critical",
  read: false,
  createdAt: "2026-09-01T10:00:00.000Z",
  ...over,
});

const okResponse = (body: unknown, status = 200) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }) as unknown as Response;

describe("toIdentityAlertViews", () => {
  it("reads the endpoint's { success, data } envelope, not { alerts }", () => {
    // The screen used to read `data.alerts`, which this endpoint never sends.
    const views = toIdentityAlertViews({ success: true, data: [serverAlert()] });
    expect(views).toHaveLength(1);
    expect(toIdentityAlertViews({ alerts: [serverAlert()] })).toEqual([]);
  });

  it("renames the fields the screen and server disagree on", () => {
    const [view] = toIdentityAlertViews({ data: [serverAlert()] });
    expect(view.description).toBe(
      "A credit application was submitted that you did not recognise.",
    );
    expect(view.timestamp.toISOString()).toBe("2026-09-01T10:00:00.000Z");
    // `resolved` means "the user has seen it" — there is no resolved column.
    expect(view.resolved).toBe(false);
    expect(toIdentityAlertViews({ data: [serverAlert({ read: true })] })[0].resolved).toBe(true);
  });

  it("collapses critical to high, since the screen has no critical", () => {
    expect(toIdentityAlertViews({ data: [serverAlert()] })[0].severity).toBe("high");
    expect(
      toIdentityAlertViews({ data: [serverAlert({ severity: "low" })] })[0].severity,
    ).toBe("low");
  });

  it.each([
    ["fraud_alert", "suspicious_activity"],
    ["identity_theft", "suspicious_activity"],
    ["new_inquiry", "hard_inquiry"],
    ["new_account", "new_account"],
    ["address_change", "address_change"],
  ])("maps server type %s to %s", (serverType, expected) => {
    const [view] = toIdentityAlertViews({ data: [serverAlert({ type: serverType })] });
    expect(view.type).toBe(expected);
  });

  it("drops a category the screen cannot render rather than mislabelling it", () => {
    expect(toIdentityAlertViews({ data: [serverAlert({ type: "score_increase" })] })).toEqual([]);
  });

  it("falls back to the title when the message is empty", () => {
    const [view] = toIdentityAlertViews({ data: [serverAlert({ message: "" })] });
    expect(view.description).toBe("Possible fraudulent application");
  });

  it("survives a malformed payload instead of throwing into the render", () => {
    expect(toIdentityAlertViews(null)).toEqual([]);
    expect(toIdentityAlertViews({ data: null })).toEqual([]);
    expect(toIdentityAlertViews("nonsense")).toEqual([]);
  });

  it("does not crash on an unparseable date", () => {
    const [view] = toIdentityAlertViews({ data: [serverAlert({ createdAt: "not a date" })] });
    expect(Number.isNaN(view.timestamp.getTime())).toBe(false);
  });
});

describe("fetchIdentityAlerts", () => {
  it("asks only for the categories this screen displays", async () => {
    const fetchImpl = jest.fn().mockResolvedValue(okResponse({ data: [] }));
    await fetchIdentityAlerts(fetchImpl as unknown as typeof fetch);
    const url = fetchImpl.mock.calls[0][0] as string;
    for (const type of IDENTITY_ALERT_TYPES) {
      expect(decodeURIComponent(url)).toContain(type);
    }
    // Fetching everything and filtering client-side would ship the user's whole
    // credit event history to a screen that shows five categories.
    expect(decodeURIComponent(url)).not.toContain("score_increase");
  });

  it("reports a 403 as not-entitled, never as an empty list", async () => {
    const fetchImpl = jest.fn().mockResolvedValue(okResponse({}, 403));
    const result = await fetchIdentityAlerts(fetchImpl as unknown as typeof fetch);
    expect(result).toEqual({ status: "not-entitled" });
  });

  it("reports a server error as failed, never as an empty list", async () => {
    const fetchImpl = jest.fn().mockResolvedValue(okResponse({}, 500));
    const result = await fetchIdentityAlerts(fetchImpl as unknown as typeof fetch);
    expect(result).toEqual({ status: "failed", reason: "HTTP 500" });
  });

  it("reports a network failure as failed", async () => {
    const fetchImpl = jest.fn().mockRejectedValue(new Error("offline"));
    const result = await fetchIdentityAlerts(fetchImpl as unknown as typeof fetch);
    expect(result).toEqual({ status: "failed", reason: "offline" });
  });

  it("returns ok with an empty list when the user genuinely has none", async () => {
    const fetchImpl = jest.fn().mockResolvedValue(okResponse({ success: true, data: [] }));
    const result = await fetchIdentityAlerts(fetchImpl as unknown as typeof fetch);
    expect(result).toEqual({ status: "ok", alerts: [] });
  });
});
