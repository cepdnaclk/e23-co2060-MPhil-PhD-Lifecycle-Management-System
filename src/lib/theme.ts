import { ACCOUNT_PREFERENCES_EVENT, ACCOUNT_PREFERENCES_STORAGE, readAccountAppearance } from "@/lib/account/appearance";
import type { AccountTheme } from "@/lib/account/model";

export const THEME_STORAGE_KEY = "pgsms-theme";
export const DARK_THEME_QUERY = "(prefers-color-scheme: dark)";

type Theme = "light" | "dark";

function readThemePreference(): Theme | null {
  try {
    const preference = window.localStorage.getItem(THEME_STORAGE_KEY);
    return preference === "light" || preference === "dark" ? preference : null;
  } catch {
    return null;
  }
}

function applyTheme(isDark: boolean) {
  document.documentElement.classList.toggle("dark", isDark);
}

export function previewAccountTheme(theme: AccountTheme) {
  applyTheme(theme === "DARK" || (theme === "SYSTEM" && window.matchMedia(DARK_THEME_QUERY).matches));
}

let sessionPreference: Theme | null = null;

export function setThemePreference(theme: Theme) {
  sessionPreference = theme;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Keep the current preference usable when storage is unavailable.
  }
  applyTheme(theme === "dark");
}

export function syncThemePreference() {
  const media = window.matchMedia(DARK_THEME_QUERY);
  const sync = () => {
    const account = readAccountAppearance(document.cookie);
    if (account?.theme) {
      previewAccountTheme(account.theme);
      return;
    }
    const preference = sessionPreference ?? readThemePreference();
    applyTheme(preference === null ? media.matches : preference === "dark");
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY && event.key !== ACCOUNT_PREFERENCES_STORAGE && event.key !== null) return;
    if (event.key === THEME_STORAGE_KEY || event.key === null) sessionPreference = null;
    sync();
  };

  sync();
  media.addEventListener("change", sync);
  window.addEventListener("storage", onStorage);
  window.addEventListener(ACCOUNT_PREFERENCES_EVENT, sync);
  return () => {
    media.removeEventListener("change", sync);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(ACCOUNT_PREFERENCES_EVENT, sync);
  };
}
