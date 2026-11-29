"use client";

import { Moon, Sun } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { previewAccountTheme, setThemePreference } from "@/lib/theme";
import { changeAccountPreferences, currentAccountAppearance } from "@/lib/account/client";
import { useDarkTheme } from "./use-dark-theme";
import styles from "./theme-toggle.module.css";

export function ThemeToggle({ className, showLabel = false }: { className?: string; showLabel?: boolean }) {
  const isDark = useDarkTheme();
  const [status, setStatus] = useState("");

  function toggle() {
    const next = isDark ? "light" : "dark";
    setStatus("");
    if (!currentAccountAppearance()) {
      setThemePreference(next);
      return;
    }
    const theme = next === "light" ? "LIGHT" : "DARK";
    void changeAccountPreferences({ theme }, { preview: () => previewAccountTheme(theme) })
      .then(({ savedToAccount }) => {
        if (!savedToAccount) setStatus("Theme changed in this browser. Account sync is unavailable.");
      })
      .catch(() => setStatus("The theme preference could not be saved. Try again."));
  }

  return (
    <>
    <button
      type="button"
      className={cn(styles.toggle, className)}
      aria-label="Dark mode"
      aria-pressed={isDark}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={toggle}
    >
      <Moon aria-hidden="true" className="dark:hidden" />
      <Sun aria-hidden="true" className="hidden dark:block" />
      {showLabel ? <span>Dark mode</span> : null}
    </button>
    {status && <span className="sr-only" role="alert">{status}</span>}
    </>
  );
}
