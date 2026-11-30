import { ACCOUNT_MOTIONS, ACCOUNT_THEMES, type AccountMotion, type AccountTheme } from "./model";

export const ACCOUNT_HINT_KEY = "pgsms-account-hint";
export const ACCOUNT_APPEARANCE_KEY = "pgsms-account-appearance";
export const ACCOUNT_APPEARANCE_OVERRIDE_KEY = "pgsms-account-appearance-override";
export const ACCOUNT_PREFERENCES_EVENT = "pgsms:preferences-changed";
export const ACCOUNT_PREFERENCES_STORAGE = "pgsms-preferences-update";

function cookieValue(cookies: string, key: string) {
  return cookies.split(";").map((entry) => entry.trim()).find((entry) => entry.startsWith(`${key}=`))
    ?.slice(key.length + 1);
}

export function readAppearanceMarker(cookies: string) {
  const marker = cookieValue(cookies, ACCOUNT_HINT_KEY);
  return marker && /^[a-f\d-]{36}$/i.test(marker) ? marker : null;
}

export function readAccountAppearanceOverride(cookies: string) {
  const marker = readAppearanceMarker(cookies);
  const [owner, theme, motion] = cookieValue(cookies, ACCOUNT_APPEARANCE_OVERRIDE_KEY)?.split(".") ?? [];
  if (!marker || owner !== marker) return null;
  return {
    theme: ACCOUNT_THEMES.find((choice) => choice === theme) ?? null,
    motion: ACCOUNT_MOTIONS.find((choice) => choice === motion) ?? null,
  };
}

export function readAccountAppearance(cookies: string) {
  const marker = readAppearanceMarker(cookies);
  if (!marker) return null;
  const stored = cookieValue(cookies, ACCOUNT_APPEARANCE_KEY)?.split(".");
  const [owner, theme, motion, sidebar] = stored?.[0] === marker ? stored : [];
  const override = readAccountAppearanceOverride(cookies);
  if (!owner && !override) return null;
  return {
    theme: override?.theme ?? ACCOUNT_THEMES.find((choice) => choice === theme) ?? null,
    motion: override?.motion ?? ACCOUNT_MOTIONS.find((choice) => choice === motion) ?? null,
    sidebarExpanded: sidebar === "1" ? true : sidebar === "0" ? false : null,
  };
}

export function serializeAccountAppearance(marker: string, theme: AccountTheme | null, motion: AccountMotion | null, sidebar: boolean | null) {
  return [marker, theme ?? "-", motion ?? "-", sidebar === null ? "-" : Number(sidebar)].join(".");
}

// Both pre-paint scripts use the same cookie matching rule as the live preference listeners.
export const appearanceBootstrap = `
  const cookieValue = (key) => document.cookie.split(";")
    .map((entry) => entry.trim()).find((entry) => entry.startsWith(key + "="))?.slice(key.length + 1);
  const marker = cookieValue(${JSON.stringify(ACCOUNT_HINT_KEY)});
  const appearance = cookieValue(${JSON.stringify(ACCOUNT_APPEARANCE_KEY)})?.split(".");
  const validMarker = marker && /^[a-f\\d-]{36}$/i.test(marker);
  const saved = validMarker && appearance?.[0] === marker ? appearance : [];
  const fallback = cookieValue(${JSON.stringify(ACCOUNT_APPEARANCE_OVERRIDE_KEY)})?.split(".");
  const override = validMarker && fallback?.[0] === marker ? fallback : [];
  const account = [
    marker,
    ${JSON.stringify(ACCOUNT_THEMES)}.includes(override[1]) ? override[1] : saved[1],
    ${JSON.stringify(ACCOUNT_MOTIONS)}.includes(override[2]) ? override[2] : saved[2],
  ];
`;
