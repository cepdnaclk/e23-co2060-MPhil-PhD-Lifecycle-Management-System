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
    applyPreference(sessionPreference ?? readPreference() ?? (media?.matches ? "off" : "on"));
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key !== MOTION_STORAGE_KEY && event.key !== null) return;
    sessionPreference = null;
    sync();
  };

  sync();
  media?.addEventListener("change", sync);
  window.addEventListener("storage", onStorage);
  return () => {
    media?.removeEventListener("change", sync);
    window.removeEventListener("storage", onStorage);
  };
}
