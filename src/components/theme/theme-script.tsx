import { DARK_THEME_QUERY, THEME_STORAGE_KEY } from "@/lib/theme";

// A parser-blocking script in the document head applies the preference before paint.
const initializeTheme = `(() => {
  let preference;
  try { preference = localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)}); } catch {}
  const dark = preference === "dark" ||
    (preference !== "light" && matchMedia(${JSON.stringify(DARK_THEME_QUERY)}).matches);
  document.documentElement.classList.toggle("dark", dark);
})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: initializeTheme }} />;
}
