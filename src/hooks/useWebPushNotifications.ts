/**
 * useWebPushNotifications Hook
 *
 * React hook for managing Web Push notifications in the browser:
 * - Permission management
 * - Subscription handling
 * - Service worker registration
 */

"use client";

import { useState, useEffect, useCallback } from "react";
import { webPushClient } from "@/lib/notifications/web-push-service";

export type PushPermissionStatus =
  | NotificationPermission
  | "unsupported"
  | "loading";

export interface UseWebPushNotificationsReturn {
  /** Whether push notifications are supported in this browser */
  isSupported: boolean;
  /**
   * Whether this deployment holds a VAPID key. `null` while unknown.
   *
   * Distinct from `isSupported`: the browser can be perfectly capable and the
   * server still have nothing to sign with, and telling a user to change their
   * browser settings in that case sends them after the wrong problem.
   */
  isConfigured: boolean | null;
  /** Current permission status */
  permission: PushPermissionStatus;
  /** Whether the user is currently subscribed */
  isSubscribed: boolean;
  /** Whether an operation is in progress */
  isLoading: boolean;
  /** Error message if any */
  error: string | null;
  /** Request notification permission */
  requestPermission: () => Promise<NotificationPermission>;
  /** Subscribe to push notifications */
  subscribe: () => Promise<boolean>;
  /** Unsubscribe from push notifications */
  unsubscribe: () => Promise<boolean>;
  /** Check current subscription status */
  checkSubscription: () => Promise<boolean>;
}

export function useWebPushNotifications(
  userId?: string,
): UseWebPushNotificationsReturn {
  const [isSupported, setIsSupported] = useState(false);
  const [permission, setPermission] = useState<PushPermissionStatus>("loading");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  /**
   * Whether the server actually holds a VAPID key.
   *
   * `null` until the fetch settles, so the UI can hold rather than flash
   * "unavailable" on every load. When the key is unconfigured the route answers
   * 503, and this hook used to swallow that silently: the toggle went on
   * offering to enable notifications, and the user only learned the service was
   * not configured after clicking a switch that could never work.
   */
  const [isConfigured, setIsConfigured] = useState<boolean | null>(null);

  // Check support and initial permission on mount
  useEffect(() => {
    const supported = webPushClient.isSupported();
    setIsSupported(supported);

    if (supported) {
      setPermission(webPushClient.getPermissionStatus());
    } else {
      setPermission("unsupported");
    }
  }, []);

  // Fetch VAPID public key
  useEffect(() => {
    async function fetchVapidKey() {
      try {
        const response = await fetch("/api/notifications/push/vapid-key");
        if (!response.ok) {
          // 503 means this deployment has no VAPID key. That is a fact about
          // the install, not something the user can fix in their browser.
          setIsConfigured(false);
          return;
        }
        const data = (await response.json()) as { publicKey?: string };
        const key =
          typeof data.publicKey === "string" && data.publicKey.length > 0
            ? data.publicKey
            : null;
        setVapidPublicKey(key);
        setIsConfigured(key !== null);
      } catch {
        setIsConfigured(false);
      }
    }

    if (isSupported) {
      fetchVapidKey();
    }
  }, [isSupported]);

  // Check subscription status when permission is granted
  useEffect(() => {
    if (permission === "granted") {
      checkSubscription();
    }
  }, [permission]);

  /**
   * Check if user is currently subscribed
   */
  const checkSubscription = useCallback(async (): Promise<boolean> => {
    if (!isSupported) return false;

    try {
      const subscription = await webPushClient.getSubscription();
      const subscribed = subscription !== null;
      setIsSubscribed(subscribed);
      return subscribed;
    } catch (err) {
      // Failed to check subscription
      return false;
    }
  }, [isSupported]);

  /**
   * Request notification permission from user
   */
  const requestPermission =
    useCallback(async (): Promise<NotificationPermission> => {
      if (!isSupported) {
        setError("Push notifications are not supported in this browser");
        return "denied";
      }

      setIsLoading(true);
      setError(null);

      try {
        const result = await webPushClient.requestPermission();
        setPermission(result);
        return result;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Permission request failed";
        setError(message);
        return "denied";
      } finally {
        setIsLoading(false);
      }
    }, [isSupported]);

  /**
   * Subscribe to push notifications
   */
  const subscribe = useCallback(async (): Promise<boolean> => {
    if (!isSupported) {
      setError("Push notifications are not supported");
      return false;
    }

    if (!vapidPublicKey) {
      setError("Push notification service is not configured");
      return false;
    }

    if (permission !== "granted") {
      const newPermission = await requestPermission();
      if (newPermission !== "granted") {
        setError("Notification permission denied");
        return false;
      }
    }

    setIsLoading(true);
    setError(null);

    try {
      // Subscribe to push via service worker
      const subscription = await webPushClient.subscribe(vapidPublicKey);

      if (!subscription) {
        throw new Error("Failed to create push subscription");
      }

      // Register subscription with backend
      if (userId) {
        const response = await fetch("/api/notifications/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId,
            subscription,
            userAgent: navigator.userAgent,
          }),
        });

        if (!response.ok) {
          throw new Error("Failed to register subscription with server");
        }
      }

      setIsSubscribed(true);
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Subscription failed";
      setError(message);
      // Push subscription error - state updated
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [isSupported, vapidPublicKey, permission, userId, requestPermission]);

  /**
   * Unsubscribe from push notifications
   */
  const unsubscribe = useCallback(async (): Promise<boolean> => {
    if (!isSupported) return false;

    setIsLoading(true);
    setError(null);

    try {
      // Get current subscription before unsubscribing
      const currentSubscription = await webPushClient.getSubscription();

      // Unsubscribe from push manager
      const success = await webPushClient.unsubscribe();

      if (!success) {
        throw new Error("Failed to unsubscribe from push notifications");
      }

      // Remove subscription from backend
      if (userId && currentSubscription?.endpoint) {
        await fetch(
          `/api/notifications/push/subscribe?userId=${userId}&endpoint=${encodeURIComponent(currentSubscription.endpoint)}`,
          { method: "DELETE" },
        );
      }

      setIsSubscribed(false);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unsubscribe failed";
      setError(message);
      // Push unsubscribe error - state updated
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [isSupported, userId]);

  return {
    isSupported,
    isConfigured,
    permission,
    isSubscribed,
    isLoading,
    error,
    requestPermission,
    subscribe,
    unsubscribe,
    checkSubscription,
  };
}

export default useWebPushNotifications;
