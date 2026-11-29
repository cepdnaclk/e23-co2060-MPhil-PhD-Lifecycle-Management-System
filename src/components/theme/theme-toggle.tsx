"use client";

import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { setThemePreference } from "@/lib/theme";
import { useDarkTheme } from "./use-dark-theme";
import styles from "./theme-toggle.module.css";

export function ThemeToggle({ className, showLabel = false }: { className?: string; showLabel?: boolean }) {
  const isDark = useDarkTheme();

  return (
    <button
      type="button"
      className={cn(styles.toggle, className)}
      aria-label="Dark mode"
      aria-pressed={isDark}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setThemePreference(isDark ? "light" : "dark")}
    >
      <Moon aria-hidden="true" className="dark:hidden" />
      <Sun aria-hidden="true" className="hidden dark:block" />
      {showLabel ? <span>Dark mode</span> : null}
    </button>
  );
}
