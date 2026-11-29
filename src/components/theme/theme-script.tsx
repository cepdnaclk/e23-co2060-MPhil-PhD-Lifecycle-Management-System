import { DARK_THEME_QUERY, THEME_STORAGE_KEY } from "@/lib/theme";
import { appearanceBootstrap } from "@/lib/account/appearance";

// A parser-blocking script in the document head applies the preference before paint.
const initializeTheme = `(() => {
  ${appearanceBootstrap}
  let preference;
  try { preference = localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)}); } catch {}
  if (account?.[1] === "LIGHT" || account?.[1] === "DARK") preference = account[1].toLowerCase();
  if (account?.[1] === "SYSTEM") preference = null;
  const dark = preference === "dark" ||
    (preference !== "light" && matchMedia(${JSON.stringify(DARK_THEME_QUERY)}).matches);
  document.documentElement.classList.toggle("dark", dark);
})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: initializeTheme }} />;
}
