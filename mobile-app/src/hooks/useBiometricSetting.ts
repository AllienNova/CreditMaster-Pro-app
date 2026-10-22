/**
 * The one source of truth for "biometric unlock" in the UI.
 *
 * Three screens showed a "Biometric Login" switch backed by useState(true):
 * never saved, never enforced, reset on every visit. biometricService (expo-
 * local-authentication + SecureStore) existed and was imported by nothing.
 */
import { useCallback, useEffect, useState } from "react";
import { biometricService, BiometricType } from "../services/biometrics/biometricService";

export interface BiometricSetting {
  loading: boolean;
  available: boolean;
  enabled: boolean;
  label: string;
  /** Returns false if the user cancelled or the device refused. */
  setEnabled: (next: boolean) => Promise<boolean>;
}

function labelFor(type: BiometricType | undefined): string {
  switch (type) {
    case BiometricType.FaceID:
      return "Face ID";
    case BiometricType.FacialRecognition:
      return "Face unlock";
    case BiometricType.TouchID:
      return "Touch ID";
    case BiometricType.Fingerprint:
      return "Fingerprint unlock";
    default:
      return "Biometric unlock";
  }
}

export function useBiometricSetting(): BiometricSetting {
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(false);
  const [enabled, setEnabledState] = useState(false);
  const [label, setLabel] = useState("Biometric unlock");

  useEffect(() => {
    let active = true;
    (async () => {
      const caps = await biometricService.getCapabilities();
      const on = await biometricService.isBiometricEnabled();
      if (!active) return;
      setAvailable(caps.isAvailable && caps.isEnrolled);
      setLabel(labelFor(caps.biometricType));
      setEnabledState(on);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const setEnabled = useCallback(async (next: boolean) => {
    const ok = await biometricService.setBiometricEnabled(next);
    if (ok) setEnabledState(next);
    return ok;
  }, []);

  return { loading, available, enabled, label, setEnabled };
}

export default useBiometricSetting;
