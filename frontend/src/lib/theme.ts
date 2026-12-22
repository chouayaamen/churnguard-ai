import { useCallback, useEffect, useState } from "react";

export type ThemeMode = "light" | "dark" | "system";
export type Density = "comfortable" | "compact";

export const THEME_STORAGE_KEY = "averta-theme";
export const DENSITY_STORAGE_KEY = "averta-density";
const THEME_EVENT = "averta-theme-change";

function prefersDark(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

export function readStoredTheme(): ThemeMode {
  if (typeof window === "undefined") return "system";
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") return stored;
  } catch {
    // Storage may be unavailable; fall through to the OS preference.
  }
  return "system";
}

export function applyTheme(mode: ThemeMode, persist = true): void {
  if (typeof document === "undefined") return;
  const dark = mode === "dark" || (mode === "system" && prefersDark());
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  if (persist) {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore unavailable storage.
    }
  }
}

export function useThemeMode(): {
  mode: ThemeMode;
  resolved: "light" | "dark";
  setMode: (mode: ThemeMode) => void;
} {
  const [mode, setModeState] = useState<ThemeMode>(() => readStoredTheme());
  const [systemDark, setSystemDark] = useState<boolean>(() => prefersDark());

  const setMode = useCallback((next: ThemeMode) => {
    applyTheme(next);
    setModeState(next);
    try {
      window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: next }));
    } catch {
      // Ignore environments without CustomEvent.
    }
  }, []);

  // Apply the resolved class whenever the stored mode or the OS preference changes.
  useEffect(() => {
    applyTheme(mode, false);
  }, [mode, systemDark]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener("change", onChange);
    const onExternal = (event: Event) => {
      const detail = (event as CustomEvent<ThemeMode>).detail;
      if (detail === "light" || detail === "dark" || detail === "system") setModeState(detail);
    };
    window.addEventListener(THEME_EVENT, onExternal);
    return () => {
      media.removeEventListener("change", onChange);
      window.removeEventListener(THEME_EVENT, onExternal);
    };
  }, []);

  const resolved: "light" | "dark" =
    mode === "dark" || (mode === "system" && systemDark) ? "dark" : "light";
  return { mode, resolved, setMode };
}

export function readDensity(): Density {
  if (typeof window === "undefined") return "comfortable";
  try {
    return window.localStorage.getItem(DENSITY_STORAGE_KEY) === "compact"
      ? "compact"
      : "comfortable";
  } catch {
    return "comfortable";
  }
}

export function applyDensity(density: Density): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("density-compact", density === "compact");
  try {
    window.localStorage.setItem(DENSITY_STORAGE_KEY, density);
  } catch {
    // Ignore unavailable storage.
  }
}
