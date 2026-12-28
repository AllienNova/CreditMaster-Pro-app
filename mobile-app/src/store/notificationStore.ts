/**
 * Fynvita Notification Store
 * Manages push notifications, in-app notifications, and preferences
 */

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { notificationApi } from "../services/api";
import type { Notification } from "../services/api/types";
import type { NotificationSettings } from "../services/api/user";

const MARK_READ_FAILED = "We couldn't mark that as read. Please try again.";
const MARK_ALL_FAILED =
  "We couldn't mark your notifications as read. Please try again.";
const DELETE_FAILED = "We couldn't delete that notification. Please try again.";

interface NotificationState {
  // Notifications
  notifications: Notification[];
  unreadCount: number;
  totalNotifications: number;

  // Preferences
  preferences: NotificationSettings | null;

  // Push token
  pushToken: string | null;
  pushPermissionGranted: boolean;

  // Loading states
  isLoading: boolean;
  isLoadingPreferences: boolean;

  // Error: the last load that failed
  error: string | null;
  /** The last mark-read or delete that failed; the list itself is still good. */
  actionError: string | null;

  // Actions - Notifications
  fetchNotifications: (params?: {
    page?: number;
    unreadOnly?: boolean;
  }) => Promise<void>;
  markAsRead: (notificationId: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (notificationId: string) => Promise<void>;

  // Actions - Preferences
  fetchPreferences: () => Promise<void>;
  updatePreferences: (
    preferences: Partial<NotificationSettings>,
  ) => Promise<boolean>;

  // Actions - Push
  setPushToken: (token: string) => void;
  registerPushToken: (platform: "ios" | "android") => Promise<boolean>;
  setPushPermissionGranted: (granted: boolean) => void;

  // Actions - Utility
  clearError: () => void;
  resetStore: () => void;
}

const initialState = {
  notifications: [],
  unreadCount: 0,
  totalNotifications: 0,
  preferences: null,
  pushToken: null,
  pushPermissionGranted: false,
  isLoading: false,
  isLoadingPreferences: false,
  error: null,
  actionError: null,
};

export const useNotificationStore = create<NotificationState>()(
  persist(
    (set, get) => ({
      ...initialState,

      fetchNotifications: async (params) => {
        set({ isLoading: true, error: null });
        try {
          const response = await notificationApi.getAll(params);
          if (response.success && response.data) {
            const { notifications, unreadCount } = response.data;
            set({
              notifications,
              unreadCount,
              totalNotifications: notifications.length,
              isLoading: false,
            });
          } else {
            set({
              error: response.error?.message ?? "Failed to fetch notifications",
              isLoading: false,
            });
          }
        } catch (error) {
          set({
            error:
              error instanceof Error
                ? error.message
                : "Failed to fetch notifications",
            isLoading: false,
          });
        }
      },

      markAsRead: async (notificationId) => {
        set({ actionError: null });
        try {
          const response = await notificationApi.markAsRead(notificationId);
          if (!response.success) {
            set({ actionError: MARK_READ_FAILED });
            return;
          }
          set((state) => {
            // Pressed twice, it was counted off twice.
            const wasUnread = state.notifications.some(
              (n) => n.id === notificationId && !n.read,
            );
            return {
              notifications: state.notifications.map((n) =>
                n.id === notificationId ? { ...n, read: true } : n,
              ),
              unreadCount: Math.max(0, state.unreadCount - (wasUnread ? 1 : 0)),
            };
          });
        } catch {
          set({ actionError: MARK_READ_FAILED });
        }
      },

      markAllAsRead: async () => {
        set({ actionError: null });
        try {
          const response = await notificationApi.markAllAsRead();
          if (response.success) {
            set((state) => ({
              notifications: state.notifications.map((n) => ({
                ...n,
                read: true,
              })),
              unreadCount: 0,
            }));
          } else {
            set({ actionError: MARK_ALL_FAILED });
          }
        } catch {
          set({ actionError: MARK_ALL_FAILED });
        }
      },

      deleteNotification: async (notificationId) => {
        set({ actionError: null });
        try {
          const response = await notificationApi.delete(notificationId);
          if (response.success) {
            set((state) => {
              const notification = state.notifications.find(
                (n) => n.id === notificationId,
              );
              return {
                notifications: state.notifications.filter(
                  (n) => n.id !== notificationId,
                ),
                unreadCount:
                  notification && !notification.read
                    ? Math.max(0, state.unreadCount - 1)
                    : state.unreadCount,
                totalNotifications: state.totalNotifications - 1,
              };
            });
          } else {
            set({ actionError: DELETE_FAILED });
          }
        } catch {
          set({ actionError: DELETE_FAILED });
        }
      },

      fetchPreferences: async () => {
        set({ isLoadingPreferences: true });
        try {
          const response = await notificationApi.getPreferences();
          if (response.success && response.data) {
            set({ preferences: response.data, isLoadingPreferences: false });
          } else {
            set({ isLoadingPreferences: false });
          }
        } catch {
          set({ isLoadingPreferences: false });
        }
      },

      updatePreferences: async (preferences) => {
        try {
          const response = await notificationApi.updatePreferences(preferences);
          if (response.success && response.data) {
            set({ preferences: response.data });
            return true;
          }
          return false;
        } catch {
          return false;
        }
      },

      setPushToken: (token) => set({ pushToken: token }),

      registerPushToken: async (platform) => {
        const { pushToken } = get();
        if (!pushToken) return false;

        try {
          const response = await notificationApi.registerPushToken(
            pushToken,
            platform,
          );
          return response.success;
        } catch {
          return false;
        }
      },

      setPushPermissionGranted: (granted) =>
        set({ pushPermissionGranted: granted }),

      clearError: () => set({ error: null, actionError: null }),

      resetStore: () => set(initialState),
    }),
    {
      name: "cpfi-notification-store",
      storage: createJSONStorage(() => AsyncStorage),
      // Preferences are read from the server each time: a saved copy outlived
      // the account it belonged to, and older ones have another shape.
      version: 1,
      migrate: (saved) => {
        const { pushToken = null, pushPermissionGranted = false } = (saved ??
          {}) as Partial<NotificationState>;
        return { pushToken, pushPermissionGranted };
      },
      partialize: (state) => ({
        pushToken: state.pushToken,
        pushPermissionGranted: state.pushPermissionGranted,
      }),
    },
  ),
);

// Selectors
export const selectNotifications = (state: NotificationState) =>
  state.notifications;
export const selectUnreadNotifications = (state: NotificationState) =>
  state.notifications.filter((n) => !n.read);
export const selectUnreadCount = (state: NotificationState) =>
  state.unreadCount;
export const selectNotificationsByType =
  (type: Notification["type"]) => (state: NotificationState) =>
    state.notifications.filter((n) => n.type === type);
export const selectPushEnabled = (state: NotificationState) =>
  state.pushPermissionGranted && !!state.pushToken;
