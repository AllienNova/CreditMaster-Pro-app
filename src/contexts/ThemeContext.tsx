"use client";

/**
 * Theme Context Provider
 *
 * Provides dark/light mode support with:
 * - System preference detection
 * - Local storage persistence
 * - Smooth transitions
 * - SSR-safe implementation
 */

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from "react";

export type Theme = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextType | null>(null);

const STORAGE_KEY = "fynvita-theme";

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  try {
    const mediaQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
    return mediaQuery?.matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

function getStoredTheme(storageKey: string, defaultTheme: Theme): Theme {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === "light" || stored === "dark" || stored === "system") {
      return stored;
    }
  } catch {
    // Storage can be unavailable; the configured theme still works in memory.
  }
  return defaultTheme;
}

function applyTheme(resolved: ResolvedTheme) {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(resolved);

  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) {
    const background = getComputedStyle(root)
      .getPropertyValue("--background")
      .trim();
    metaThemeColor.setAttribute(
      "content",
      background
        ? `hsl(${background})`
        : resolved === "dark"
          ? "#0f172a"
          : "#ffffff",
    );
  }
}

interface ThemeProviderProps {
  children: React.ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
}

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = STORAGE_KEY,
}: ThemeProviderProps) {
  const [theme, setThemeState] = useState<Theme>(defaultTheme);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(
    defaultTheme === "dark" ? "dark" : "light",
  );
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    setThemeState(getStoredTheme(storageKey, defaultTheme));
    setInitialized(true);
  }, [storageKey, defaultTheme]);

  useEffect(() => {
    if (!initialized) return;

    const updateTheme = (resolved: ResolvedTheme) => {
      setResolvedTheme(resolved);
      applyTheme(resolved);
    };
    updateTheme(theme === "system" ? getSystemTheme() : theme);

    if (theme !== "system") return;

    try {
      const mediaQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
      if (!mediaQuery) return;

      const handleChange = (event: MediaQueryListEvent) => {
        updateTheme(event.matches ? "dark" : "light");
      };
      mediaQuery.addEventListener("change", handleChange);
      return () => mediaQuery.removeEventListener("change", handleChange);
    } catch {
      // Keep the resolved theme when the browser cannot observe preferences.
    }
  }, [theme, initialized]);

  const setTheme = useCallback(
    (newTheme: Theme) => {
      setThemeState(newTheme);
      try {
        window.localStorage.setItem(storageKey, newTheme);
      } catch {
        // A denied or full store must not prevent an in-memory theme change.
      }
    },
    [storageKey],
  );

  const toggleTheme = useCallback(() => {
    const newTheme = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(newTheme);
  }, [resolvedTheme, setTheme]);

  const value: ThemeContextType = {
    theme,
    resolvedTheme,
    setTheme,
    toggleTheme,
    isDark: resolvedTheme === "dark",
  };

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}

export default ThemeContext;
