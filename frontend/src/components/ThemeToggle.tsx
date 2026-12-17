import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "../lib/format";

type Theme = "light" | "dark";

function readInitialTheme(): Theme {
  if (typeof document === "undefined") return "light";
  if (document.documentElement.classList.contains("dark")) return "dark";
  try {
    return window.localStorage.getItem("averta-theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

/**
 * Light/dark theme switch. The `dark` class on <html> drives all theme tokens;
 * the choice is persisted in localStorage under `averta-theme` and the initial
 * class is applied by an inline script in index.html before first paint.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>(readInitialTheme);

  useEffect(() => {
    const isDark = theme === "dark";
    document.documentElement.classList.toggle("dark", isDark);
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
    try {
      window.localStorage.setItem("averta-theme", theme);
    } catch {
      // Storage may be unavailable (for example private browsing); the toggle still works.
    }
  }, [theme]);

  const isDark = theme === "dark";
  const label = isDark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
      className={cn(
        "inline-flex h-8 w-8 items-center justify-center rounded-xl border border-line bg-surface text-ink-500 shadow-sm transition hover:bg-panel hover:text-ink-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40",
        className,
      )}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
