/**
 * `useWebPushNotifications` — what happens when the server has no VAPID key.
 *
 * The key fetch used to be `if (response.ok) { … }` with an empty catch, so a
 * 503 left the hook in exactly the same state as a successful load: no key, no
 * error, nothing to distinguish "this deployment was never configured" from
 * "still loading". The toggle above it went on offering a switch that could
 * never work.
 *
 * ON MOCKING: MSW handler override, not `global.fetch`.
 */

import { act, renderHook, waitFor } from "@testing-library/react";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import { useWebPushNotifications } from "../useWebPushNotifications";

const VAPID = "http://localhost/api/notifications/push/vapid-key";

jest.mock("@/lib/notifications/web-push-service", () => ({
  webPushClient: {
    isSupported: () => true,
    getPermissionStatus: () => "default",
    getSubscription: async () => null,
    subscribe: async () => null,
    unsubscribe: async () => true,
  },
}));

describe("useWebPushNotifications — VAPID key availability", () => {
  it("reports configured when the server returns a key", async () => {
    server.use(
      rest.get(VAPID, (_req, res, ctx) =>
        res(ctx.json({ publicKey: "BPublicKeyValue" })),
      ),
    );

    const { result } = renderHook(() => useWebPushNotifications("u-1"));

    await waitFor(() => expect(result.current.isConfigured).toBe(true));
  });

  it("reports unconfigured on the 503 the route sends when the key is absent", async () => {
    server.use(
      rest.get(VAPID, (_req, res, ctx) =>
        res(ctx.status(503), ctx.json({ error: "VAPID public key not configured" })),
      ),
    );

    const { result } = renderHook(() => useWebPushNotifications("u-1"));

    await waitFor(() => expect(result.current.isConfigured).toBe(false));
  });

  it("reports unconfigured when the response carries an empty key", async () => {
    // A blank string is not a key, and subscribing with one fails deeper in
    // the browser API where the message is far less legible.
    server.use(
      rest.get(VAPID, (_req, res, ctx) => res(ctx.json({ publicKey: "" }))),
    );

    const { result } = renderHook(() => useWebPushNotifications("u-1"));

    await waitFor(() => expect(result.current.isConfigured).toBe(false));
  });

  it("reports unconfigured when the response has no key at all", async () => {
    server.use(rest.get(VAPID, (_req, res, ctx) => res(ctx.json({}))));

    const { result } = renderHook(() => useWebPushNotifications("u-1"));

    await waitFor(() => expect(result.current.isConfigured).toBe(false));
  });

  it("reports unconfigured when the request fails outright", async () => {
    server.use(rest.get(VAPID, (_req, res) => res.networkError("offline")));

    const { result } = renderHook(() => useWebPushNotifications("u-1"));

    await waitFor(() => expect(result.current.isConfigured).toBe(false));
  });

  it("refuses to subscribe, with a server-side reason, when unconfigured", async () => {
    server.use(
      rest.get(VAPID, (_req, res, ctx) => res(ctx.status(503), ctx.json({}))),
    );

    const { result } = renderHook(() => useWebPushNotifications("u-1"));
    await waitFor(() => expect(result.current.isConfigured).toBe(false));

    let subscribed: boolean | undefined;
    await act(async () => {
      subscribed = await result.current.subscribe();
    });

    expect(subscribed).toBe(false);
    expect(result.current.error).toMatch(/not configured/i);
  });
});
