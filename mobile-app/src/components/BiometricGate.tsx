/**
 * App lock. When the user has turned on biometric unlock, a signed-in session
 * is covered on launch, and whenever the app returns from the background
 * after LOCK_AFTER_MS, until the device confirms it is them.
 *
 * The lock is an OVERLAY: the app underneath stays mounted, so a half-written
 * dispute or form survives a lock. While the app is in the background a plain
 * cover is drawn so the app-switcher snapshot shows no financial data.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { biometricService } from "../services/biometrics/biometricService";
import { useAuthStore } from "../store/authStore";
import { Button } from "./Button";

const LOCK_AFTER_MS = 60_000;

type Cover = "none" | "privacy" | "locked";

export function BiometricGate({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const logout = useAuthStore((s) => s.logout);
  // Signed in: start covered until we know whether the lock is on, so no
  // account data is visible for even a frame before it engages.
  const [cover, setCover] = useState<Cover>(isAuthenticated ? "privacy" : "none");
  const [checking, setChecking] = useState(false);
  const enabledRef = useRef(false);
  const backgroundedAt = useRef<number | null>(null);

  const unlock = useCallback(async () => {
    setChecking(true);
    const result = await biometricService.authenticate("Unlock Fynvita");
    setChecking(false);
    if (result.success) setCover("none");
  }, []);

  const refreshEnabled = useCallback(async () => {
    enabledRef.current = await biometricService.isBiometricEnabled();
    return enabledRef.current;
  }, []);

  // Launch / sign-in.
  useEffect(() => {
    let active = true;
    if (!isAuthenticated) {
      setCover("none");
      return;
    }
    (async () => {
      const on = await refreshEnabled();
      if (!active) return;
      if (on) {
        setCover("locked");
        void unlock();
      } else {
        setCover("none");
      }
    })();
    return () => {
      active = false;
    };
  }, [isAuthenticated, refreshEnabled, unlock]);

  // Background / resume.
  useEffect(() => {
    const onChange = (next: AppStateStatus) => {
      if (!isAuthenticated) return;
      if (next === "inactive" || next === "background") {
        if (backgroundedAt.current === null) backgroundedAt.current = Date.now();
        // Synchronous, from the cached flag: the snapshot is taken now.
        if (enabledRef.current) {
          setCover((c) => (c === "locked" ? c : "privacy"));
        }
        void refreshEnabled();
      } else if (next === "active") {
        const away =
          backgroundedAt.current === null ? 0 : Date.now() - backgroundedAt.current;
        backgroundedAt.current = null;
        void (async () => {
          const on = await refreshEnabled();
          if (on && away >= LOCK_AFTER_MS) {
            setCover("locked");
            void unlock();
          } else {
            setCover((c) => (c === "locked" ? c : "none"));
          }
        })();
      }
    };
    const sub = AppState.addEventListener("change", onChange);
    return () => sub.remove();
  }, [isAuthenticated, refreshEnabled, unlock]);

  return (
    <View style={styles.fill}>
      {children}
      {isAuthenticated && cover !== "none" && (
        <View
          style={[StyleSheet.absoluteFill, styles.cover]}
          accessibilityViewIsModal
          importantForAccessibility="yes"
        >
          {cover === "locked" && (
            <>
              <Ionicons
                name="lock-closed"
                size={48}
                color="#047857"
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
              <Text style={styles.title} accessibilityRole="header">
                Fynvita is locked
              </Text>
              <Text style={styles.body}>Unlock to see your accounts.</Text>
              <Button
                title={checking ? "Checking…" : "Unlock"}
                onPress={() => void unlock()}
                disabled={checking}
                style={styles.button}
              />
              <Button
                title="Sign out"
                variant="ghost"
                onPress={() => {
                  setCover("none");
                  void logout();
                }}
                style={styles.button}
              />
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  cover: {
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    backgroundColor: "#FFFFFF",
    zIndex: 1000,
    elevation: 1000,
  },
  title: { fontSize: 22, fontWeight: "700", color: "#111827", marginTop: 16 },
  body: { fontSize: 16, color: "#4B5563", marginTop: 8, marginBottom: 24, textAlign: "center" },
  button: { alignSelf: "stretch", marginTop: 12 },
});

export default BiometricGate;
