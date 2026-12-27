"use client";

/**
 * Application Providers
 *
 * Wraps the application with necessary context providers:
 * - ThemeProvider for dark/light mode
 * - ToastProvider for notifications
 */

import { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ToastProvider } from "@/components/ui/Toast";
import VoiceAssistant from "@/components/voice-assistant/VoiceAssistant";
import { isChromelessRoute } from "@/components/navigation/AppShell";

interface ProvidersProps {
  children: ReactNode;
}

export function Providers({ children }: ProvidersProps) {
  const pathname = usePathname() ?? "/";
  const showFloatingVoice = !isChromelessRoute(pathname);

  return (
    <ThemeProvider defaultTheme="system">
      <ToastProvider>
        {children}
        {showFloatingVoice ? <VoiceAssistant /> : null}
      </ToastProvider>
    </ThemeProvider>
  );
}
