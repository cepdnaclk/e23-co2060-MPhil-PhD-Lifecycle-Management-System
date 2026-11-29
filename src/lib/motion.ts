import { ACCOUNT_PREFERENCES_EVENT, ACCOUNT_PREFERENCES_STORAGE, readAccountAppearance } from "@/lib/account/appearance";
import type { AccountMotion } from "@/lib/account/model";

export const MOTION_STORAGE_KEY = "pgsms-motion";
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type MotionPreference = "on" | "off";

let sessionPreference: MotionPreference | null = null;

function readPreference(): MotionPreference | null {
  try {
    const preference = window.localStorage.getItem(MOTION_STORAGE_KEY);
    return preference === "on" || preference === "off" ? preference : null;
  } catch {
    return null;
  }
}

function applyPreference(preference: MotionPreference) {
  document.documentElement.dataset.motion = preference;
}

export function previewAccountMotion(motion: AccountMotion) {
  const enabled = motion === "ON" || (motion === "SYSTEM" && !window.matchMedia?.(REDUCED_MOTION_QUERY).matches);
  applyPreference(enabled ? "on" : "off");
}

export function isMotionEnabled() {
  const preference = document.documentElement.dataset.motion;
  return preference ? preference === "on" : !window.matchMedia?.(REDUCED_MOTION_QUERY).matches;
}

export function setMotionPreference(preference: MotionPreference) {
  sessionPreference = preference;
  try {
    window.localStorage.setItem(MOTION_STORAGE_KEY, preference);
  } catch {
    // The preference still applies for the current session.
  }
  applyPreference(preference);
}

export function syncMotionPreference() {
  const media = window.matchMedia?.(REDUCED_MOTION_QUERY);
  const sync = () => {
    const account = readAccountAppearance(document.cookie);
    if (account?.motion) {
      previewAccountMotion(account.motion);
      return;
    }
    applyPreference(sessionPreference ?? readPreference() ?? (media?.matches ? "off" : "on"));
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key !== MOTION_STORAGE_KEY && event.key !== ACCOUNT_PREFERENCES_STORAGE && event.key !== null) return;
    if (event.key === MOTION_STORAGE_KEY || event.key === null) sessionPreference = null;
    sync();
  };

  sync();
  media?.addEventListener("change", sync);
  window.addEventListener("storage", onStorage);
  window.addEventListener(ACCOUNT_PREFERENCES_EVENT, sync);
  return () => {
    media?.removeEventListener("change", sync);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(ACCOUNT_PREFERENCES_EVENT, sync);
  };
}
