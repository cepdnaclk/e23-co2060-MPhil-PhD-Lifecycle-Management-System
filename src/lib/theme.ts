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
    const preference = sessionPreference ?? readThemePreference();
    applyTheme(preference === null ? media.matches : preference === "dark");
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
    sessionPreference = null;
    sync();
  };

  sync();
  media.addEventListener("change", sync);
  window.addEventListener("storage", onStorage);
  return () => {
    media.removeEventListener("change", sync);
    window.removeEventListener("storage", onStorage);
  };
}
