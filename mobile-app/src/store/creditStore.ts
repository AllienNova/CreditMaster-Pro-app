/**
 * Fynvita Credit Store
 * Manages credit scores, monitoring alerts, and credit reports
 * Enhanced with real-time updates and background sync
 */

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { creditScoreApi, creditMonitoringApi } from "../services/api";
import type {
  BureauConnection,
  MonitoringAlert,
  MonitoringSettings,
  UnavailableCreditFactor,
} from "../services/api/credit";
import type {
  ApiResponse,
  CreditScore,
  CreditFactor,
  CreditScoreHistory,
} from "../services/api/types";
import { pushNotificationService } from "../services/notifications/pushNotificationService";

/** What the server holds about monitoring: links on file and saved settings. */
export interface MonitoringOverview {
  connections: BureauConnection[];
  settings: MonitoringSettings;
}

interface CreditState {
  // Credit Scores
  scores: CreditScore[];
  scoreHistory: CreditScoreHistory | null;
  factors: CreditFactor[];
  /** Factors the server cannot measure, each with the reason. */
  unavailableFactors: UnavailableCreditFactor[];
  lastScoreUpdate: string | null; // Date of the newest score, not of the fetch
  lastScoreFetch: string | null;
  currentScore: number | null; // Computed from scores

  // Monitoring
  monitoringStatus: MonitoringOverview | null;
  alerts: MonitoringAlert[];
  unreadAlertCount: number;
  lastAlertFetch: string | null;

  // Real-time sync
  isBackgroundSyncEnabled: boolean;
  backgroundSyncInterval: number; // in milliseconds
  lastBackgroundSync: string | null;
  _backgroundSyncTimer: NodeJS.Timeout | null; // MEMORY LEAK FIX: Moved to instance scope

  // Loading states
  isLoadingScores: boolean;
  isLoadingAlerts: boolean;
  isRefreshing: boolean;
  isSyncingInBackground: boolean;

  // Errors
  scoreError: string | null;
  alertError: string | null;
  historyError: string | null;
  factorsError: string | null;
  monitoringError: string | null;

  // Actions - Scores
  fetchScores: () => Promise<void>;
  fetchScoreHistory: (months?: number) => Promise<void>;
  fetchFactors: () => Promise<void>;

  // Actions - Monitoring
  fetchMonitoringStatus: () => Promise<void>;
  fetchAlerts: (params?: { unreadOnly?: boolean }) => Promise<void>;
  /** These three resolve false when the server did not take the change. */
  acknowledgeAlert: (alertId: string) => Promise<boolean>;
  acknowledgeAllAlerts: () => Promise<boolean>;
  saveMonitoringSettings: (settings: MonitoringSettings) => Promise<boolean>;

  // Actions - Real-time Updates
  enableBackgroundSync: (intervalMs?: number) => void;
  disableBackgroundSync: () => void;
  performBackgroundSync: () => Promise<void>;
  handleScoreChange: (
    newScores: CreditScore[],
    oldScores: CreditScore[],
  ) => Promise<void>;
  handleNewAlert: (alert: MonitoringAlert) => Promise<void>;

  // Actions - Utility
  clearErrors: () => void;
  resetStore: () => void;

  // Actions - Direct setters for hooks
  setScores: (scores: CreditScore[]) => void;
  updateScore: (bureau: string, score: number) => void;
}

export type { CreditState };

const initialState = {
  scores: [] as CreditScore[],
  scoreHistory: null as CreditScoreHistory | null,
  factors: [] as CreditFactor[],
  unavailableFactors: [] as UnavailableCreditFactor[],
  lastScoreUpdate: null as string | null,
  lastScoreFetch: null as string | null,
  currentScore: null as number | null,
  monitoringStatus: null as MonitoringOverview | null,
  alerts: [] as MonitoringAlert[],
  unreadAlertCount: 0,
  lastAlertFetch: null as string | null,
  isBackgroundSyncEnabled: false,
  backgroundSyncInterval: 5 * 60 * 1000, // 5 minutes default
  lastBackgroundSync: null as string | null,
  _backgroundSyncTimer: null as NodeJS.Timeout | null, // MEMORY LEAK FIX: Timer in state
  isLoadingScores: false,
  isLoadingAlerts: false,
  isRefreshing: false,
  isSyncingInBackground: false,
  scoreError: null as string | null,
  alertError: null as string | null,
  historyError: null as string | null,
  factorsError: null as string | null,
  monitoringError: null as string | null,
};

/** The route takes days; the store's callers speak months. */
const DAYS_PER_MONTH = 30;

/**
 * The running score request. History needs to know which bureau has a score,
 * and screens ask for both at once, so history waits for this one.
 */
let scoresInFlight: Promise<void> | null = null;

function averageOf(scores: { score: number }[]): number | null {
  if (scores.length === 0) return null;
  return Math.round(
    scores.reduce((sum, s) => sum + s.score, 0) / scores.length,
  );
}

/** The date of the newest score itself, so "updated" never means "fetched". */
function newestScoreDate(scores: CreditScore[]): string | null {
  return scores.reduce<string | null>((newest, score) => {
    if (!score.date) return newest;
    return !newest || new Date(score.date) > new Date(newest)
      ? score.date
      : newest;
  }, null);
}

function trendOf(points: { score: number }[]): CreditScoreHistory["trend"] {
  const change = points[points.length - 1].score - points[0].score;
  if (change === 0) return "stable";
  return change > 0 ? "improving" : "declining";
}

function failureMessage(response: ApiResponse<unknown>, fallback: string) {
  return response.error?.message || fallback;
}

function thrownMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export const useCreditStore = create<CreditState>()(
  persist(
    (set, get) => ({
      ...initialState,

      fetchScores: () => {
        const run = async () => {
          set({ isLoadingScores: true, scoreError: null });
          try {
            const oldScores = get().scores;
            const response = await creditScoreApi.getScores();
            if (response.success && response.data) {
              const newScores = response.data;
              const now = new Date().toISOString();
              set({
                scores: newScores,
                currentScore: averageOf(newScores),
                lastScoreUpdate: newestScoreDate(newScores),
                lastScoreFetch: now,
                isLoadingScores: false,
              });

              // Check for score changes and notify
              if (oldScores.length > 0) {
                await get().handleScoreChange(newScores, oldScores);
              }
            } else {
              set({
                scoreError: failureMessage(response, "Failed to fetch scores"),
                isLoadingScores: false,
              });
            }
          } catch (error) {
            set({
              scoreError: thrownMessage(error, "Unknown error"),
              isLoadingScores: false,
            });
          }
        };
        const request = run().finally(() => {
          if (scoresInFlight === request) scoresInFlight = null;
        });
        scoresInFlight = request;
        return request;
      },

      fetchScoreHistory: async (months = 6) => {
        if (scoresInFlight) await scoresInFlight;
        // The route requires a bureau and answers 400 without one. Take it
        // from the scores already in state rather than guessing: asking for a
        // bureau the user has no score with returns an empty series, which
        // reads as "no history" when the truth is "not connected".
        //
        // This call used to send `?months=`, a parameter the route does not
        // read, so it 400'd every time and the catch below swallowed it —
        // leaving the screen with no history and no error either.
        const bureau = get().scores[0]?.bureau;
        if (!bureau) return;
        set({ isLoadingScores: true, historyError: null });

        try {
          const response = await creditScoreApi.getHistory(
            bureau,
            Math.round(months * DAYS_PER_MONTH),
          );
          if (response.success && response.data) {
            const points = Array.isArray(response.data.scores)
              ? response.data.scores
              : [];
            // No points means no history. A record of zeros would show a
            // highest and lowest score of 0 to a person who has neither.
            const history: CreditScoreHistory | null =
              points.length === 0
                ? null
                : {
                    history: points.map((point) => ({
                      date: point.date,
                      score: point.score,
                      bureau,
                    })),
                    averageScore:
                      points.reduce((sum, p) => sum + p.score, 0) /
                      points.length,
                    highestScore: Math.max(...points.map((p) => p.score)),
                    lowestScore: Math.min(...points.map((p) => p.score)),
                    trend: trendOf(points),
                    // The route returns ascending by score_date, so the FIRST
                    // point starts the period.
                    periodStart: points[0].date,
                    periodEnd: points[points.length - 1].date,
                  };
            set({ scoreHistory: history, isLoadingScores: false });
          } else {
            set({
              historyError: failureMessage(response, "Failed to fetch history"),
              isLoadingScores: false,
            });
          }
        } catch (error) {
          set({
            historyError: thrownMessage(error, "Failed to fetch history"),
            isLoadingScores: false,
          });
        }
      },

      fetchFactors: async () => {
        set({ factorsError: null });
        try {
          const response = await creditScoreApi.getFactors();
          if (response.success && response.data) {
            // No transform. This used to rebuild each factor from three field
            // names the route has never sent — `f.factor`, a numeric
            // `f.impact`, and `f.status` as the description — and hardcode
            // every category to "payment_history", which is one of the three
            // the route reports as UNCOMPUTABLE. It also called .map on an
            // object, so it threw on every call and the catch below swallowed
            // it: the store silently held an empty list in production while
            // __DEV__ showed a seeded one.
            set({
              factors: response.data.factors ?? [],
              unavailableFactors: response.data.unavailable ?? [],
            });
          } else {
            set({
              factorsError: failureMessage(response, "Failed to fetch factors"),
            });
          }
        } catch (error) {
          set({
            factorsError: thrownMessage(error, "Failed to fetch factors"),
          });
        }
      },

      fetchMonitoringStatus: async () => {
        set({ monitoringError: null });
        try {
          const [connections, settings] = await Promise.all([
            creditMonitoringApi.getBureauConnections(),
            creditMonitoringApi.getSettings(),
          ]);
          if (
            connections.success &&
            connections.data &&
            settings.success &&
            settings.data
          ) {
            set({
              monitoringStatus: {
                connections: connections.data,
                settings: settings.data,
              },
            });
            return;
          }
          set({
            monitoringError: failureMessage(
              connections.success ? settings : connections,
              "Failed to fetch monitoring status",
            ),
          });
        } catch (error) {
          set({
            monitoringError: thrownMessage(
              error,
              "Failed to fetch monitoring status",
            ),
          });
        }
      },

      fetchAlerts: async (params) => {
        set({ isLoadingAlerts: true, alertError: null });
        try {
          const oldAlerts = get().alerts;
          const response = await creditMonitoringApi.getAlerts(params);
          if (response.success && response.data) {
            const alerts = response.data.items;
            const now = new Date().toISOString();
            set({
              alerts,
              unreadAlertCount: alerts.filter(
                (a: MonitoringAlert) => !a.acknowledged,
              ).length,
              lastAlertFetch: now,
              isLoadingAlerts: false,
            });

            // Check for new alerts and notify
            if (oldAlerts.length > 0) {
              const newAlerts = alerts.filter(
                (alert: MonitoringAlert) =>
                  !oldAlerts.some((old) => old.id === alert.id),
              );
              for (const alert of newAlerts) {
                await get().handleNewAlert(alert);
              }
            }
          } else {
            set({
              alertError: failureMessage(response, "Failed to fetch alerts"),
              isLoadingAlerts: false,
            });
          }
        } catch (error) {
          set({
            alertError: thrownMessage(error, "Failed to fetch alerts"),
            isLoadingAlerts: false,
          });
        }
      },

      acknowledgeAlert: async (alertId) => {
        try {
          const response = await creditMonitoringApi.acknowledgeAlert(alertId);
          if (!response.success) return false;
          set((state) => {
            const alerts = state.alerts.map((a) =>
              a.id === alertId ? { ...a, acknowledged: true } : a,
            );
            return {
              alerts,
              unreadAlertCount: alerts.filter((a) => !a.acknowledged).length,
            };
          });
          return true;
        } catch {
          return false;
        }
      },

      acknowledgeAllAlerts: async () => {
        try {
          const response = await creditMonitoringApi.acknowledgeAllAlerts();
          if (!response.success) return false;
          set((state) => ({
            alerts: state.alerts.map((a) => ({ ...a, acknowledged: true })),
            unreadAlertCount: 0,
          }));
          return true;
        } catch {
          return false;
        }
      },

      saveMonitoringSettings: async (settings) => {
        try {
          const response = await creditMonitoringApi.saveSettings(settings);
          if (!response.success) return false;
          set((state) => ({
            monitoringStatus: state.monitoringStatus && {
              ...state.monitoringStatus,
              settings,
            },
          }));
          return true;
        } catch {
          return false;
        }
      },

      // Real-time update methods
      enableBackgroundSync: (intervalMs = 5 * 60 * 1000) => {
        // MEMORY LEAK FIX: Clear existing timer from state
        const currentTimer = get()._backgroundSyncTimer;
        if (currentTimer) {
          clearInterval(currentTimer);
        }

        // Start background sync timer
        const timer = setInterval(() => {
          get().performBackgroundSync();
        }, intervalMs);

        set({
          isBackgroundSyncEnabled: true,
          backgroundSyncInterval: intervalMs,
          _backgroundSyncTimer: timer, // MEMORY LEAK FIX: Store in state
        });

        if (__DEV__) {
          console.log(`Background sync enabled (interval: ${intervalMs}ms)`);
        }
      },

      disableBackgroundSync: () => {
        // MEMORY LEAK FIX: Clear timer from state
        const currentTimer = get()._backgroundSyncTimer;
        if (currentTimer) {
          clearInterval(currentTimer);
        }

        set({
          isBackgroundSyncEnabled: false,
          _backgroundSyncTimer: null, // MEMORY LEAK FIX: Clear state reference
        });
        if (__DEV__) {
          console.log("Background sync disabled");
        }
      },

      performBackgroundSync: async () => {
        const { isSyncingInBackground, isLoadingScores, isLoadingAlerts } =
          get();

        // Skip if already syncing or loading
        if (isSyncingInBackground || isLoadingScores || isLoadingAlerts) {
          return;
        }

        set({ isSyncingInBackground: true });

        try {
          // Fetch scores and alerts in parallel
          await Promise.all([get().fetchScores(), get().fetchAlerts()]);

          set({
            lastBackgroundSync: new Date().toISOString(),
            isSyncingInBackground: false,
          });

          if (__DEV__) {
            console.log("Background sync completed");
          }
        } catch (error) {
          if (__DEV__) console.error("Background sync failed:", error);
          set({ isSyncingInBackground: false });
        }
      },

      handleScoreChange: async (newScores, oldScores) => {
        // Detect significant score changes
        for (const newScore of newScores) {
          const oldScore = oldScores.find((s) => s.bureau === newScore.bureau);

          if (oldScore && oldScore.score !== newScore.score) {
            const change = newScore.score - oldScore.score;
            const direction = change > 0 ? "increased" : "decreased";
            const absChange = Math.abs(change);

            // Send notification for significant changes (5+ points)
            if (absChange >= 5) {
              await pushNotificationService.scheduleLocalNotification(
                `Credit score ${direction}`,
                `Your ${newScore.bureau} score ${direction} by ${absChange} points to ${newScore.score}`,
                {
                  screen: "/credit/score-detail",
                  params: { bureau: newScore.bureau },
                },
              );
            }

            if (__DEV__) {
              console.log(
                `Score change detected: ${newScore.bureau} ${oldScore.score} → ${newScore.score} (${change > 0 ? "+" : ""}${change})`,
              );
            }
          }
        }
      },

      handleNewAlert: async (alert) => {
        // Send push notification for new alert
        await pushNotificationService.scheduleLocalNotification(
          alert.title,
          alert.description,
          {
            screen: "/monitoring/alerts",
            id: alert.id,
          },
        );

        if (__DEV__) {
          console.log(`New alert notification sent: ${alert.title}`);
        }
      },

      clearErrors: () =>
        set({
          scoreError: null,
          alertError: null,
          historyError: null,
          factorsError: null,
          monitoringError: null,
        }),

      resetStore: () => {
        // MEMORY LEAK FIX: Clean up background sync timer from state
        const currentTimer = get()._backgroundSyncTimer;
        if (currentTimer) {
          clearInterval(currentTimer);
        }
        set(initialState);
      },

      setScores: (scores) => {
        const currentScore = averageOf(scores);
        set({
          scores,
          currentScore,
          lastScoreUpdate: new Date().toISOString(),
        });
      },

      updateScore: (bureau, score) => {
        const scores = get().scores.map((s) =>
          s.bureau.toLowerCase() === bureau.toLowerCase()
            ? { ...s, score, change: score - s.score }
            : s,
        );
        const currentScore = averageOf(scores);
        set({
          scores,
          currentScore,
          lastScoreUpdate: new Date().toISOString(),
        });
      },
    }),
    {
      name: "cpfi-credit-store",
      storage: createJSONStorage(() => AsyncStorage),
      // Version 0 could hold sample scores saved by a development build, and a
      // monitoring status in a shape the server never sent. Drop both.
      version: 1,
      migrate: () => ({
        scores: [],
        lastScoreUpdate: null,
      }),
      partialize: (state) => ({
        scores: state.scores,
        lastScoreUpdate: state.lastScoreUpdate,
      }),
    },
  ),
);

// Selectors
export const selectScores = (state: CreditState) => state.scores;
export const selectAverageScore = (state: CreditState) => {
  return averageOf(state.scores) ?? 0;
};
export const selectScoreByBureau = (bureau: string) => (state: CreditState) =>
  state.scores.find((s) => s.bureau.toLowerCase() === bureau.toLowerCase());
export const selectUnreadAlerts = (state: CreditState) =>
  state.alerts.filter((a) => !a.acknowledged);
export const selectIsMonitoringActive = (state: CreditState) =>
  state.monitoringStatus?.connections.some((c) => c.connected) ?? false;
export const selectLastScoreFetch = (state: CreditState) =>
  state.lastScoreFetch;
export const selectLastAlertFetch = (state: CreditState) =>
  state.lastAlertFetch;
export const selectIsBackgroundSyncEnabled = (state: CreditState) =>
  state.isBackgroundSyncEnabled;
export const selectLastBackgroundSync = (state: CreditState) =>
  state.lastBackgroundSync;
