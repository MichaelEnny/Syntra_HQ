"use client";

import { createContext, useCallback, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  resolveTheme,
  themeCookie,
  type ResolvedTheme,
  type ThemePreference,
} from "../../lib/theme/preference";

interface ThemeContextValue {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  /** The theme shown. Before hydration, System counts as light. */
  resolved: ResolvedTheme;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribeToSystemTheme(onChange: () => void) {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const systemPrefersDark = () => window.matchMedia(DARK_QUERY).matches;
// The server can't know the OS setting; CSS handles the first paint, so false is safe here.
const serverPrefersDark = () => false;

/**
 * The dashboard's themed wrapper. The server renders it with the cookie's choice, so the
 * first paint is right: `data-theme="light"` or `"dark"`, or `"system"`, which globals.css
 * resolves with a prefers-color-scheme media query. That also follows OS changes live
 * without any script; the listener here only keeps `resolved` current for Clerk.
 */
export function ThemeProvider({ initial, className, children }: { initial: ThemePreference; className?: string; children: ReactNode }) {
  const [preference, setPreferenceState] = useState(initial);
  const systemDark = useSyncExternalStore(subscribeToSystemTheme, systemPrefersDark, serverPrefersDark);

  const setPreference = useCallback((next: ThemePreference) => {
    document.cookie = themeCookie(next);
    setPreferenceState(next);
  }, []);

  return (
    <ThemeContext.Provider value={{ preference, setPreference, resolved: resolveTheme(preference, systemDark) }}>
      <div data-theme={preference} className={className}>
        {children}
      </div>
    </ThemeContext.Provider>
  );
}
