"use client";

import { secureFetch } from "@/lib/security/client-request";
import { SESSION_ABSOLUTE_MAX_AGE_SECONDS } from "@/lib/security/session";
import {
  ACCOUNT_APPEARANCE_KEY, ACCOUNT_APPEARANCE_OVERRIDE_KEY, ACCOUNT_HINT_KEY,
  ACCOUNT_PREFERENCES_EVENT, ACCOUNT_PREFERENCES_STORAGE,
  readAccountAppearance, readAccountAppearanceOverride, readAppearanceMarker, serializeAccountAppearance,
} from "./appearance";
import { DEFAULT_ACCOUNT_PREFERENCES, type AccountIdentity, type AccountPreferences } from "./model";

export const ACCOUNT_CHANGED_EVENT = "pgsms:account-changed";
export const ACCOUNT_CHANGED_STORAGE = "pgsms-account-update";
export const ACCOUNT_SESSION_STORAGE = "pgsms-account-session-change";

function notifyOtherTabs(key: string) {
  try {
    localStorage.setItem(key, crypto.randomUUID());
  } catch {
    // The current tab can still handle the change when storage is unavailable.
  }
}

export function notifyAccountChanged(identity?: AccountIdentity) {
  window.dispatchEvent(new CustomEvent(ACCOUNT_CHANGED_EVENT, { detail: identity }));
  notifyOtherTabs(ACCOUNT_CHANGED_STORAGE);
}

export function notifyAccountSessionChanged() {
  window.dispatchEvent(new Event(ACCOUNT_PREFERENCES_EVENT));
  notifyOtherTabs(ACCOUNT_SESSION_STORAGE);
}

export function clearBrowserAccountAppearance() {
  for (const key of [ACCOUNT_HINT_KEY, ACCOUNT_APPEARANCE_KEY, ACCOUNT_APPEARANCE_OVERRIDE_KEY]) {
    document.cookie = `${key}=; Path=/; Max-Age=0; SameSite=Lax; Secure`;
  }
}

export function currentAccountAppearance() {
  return typeof document === "undefined" ? null : readAccountAppearance(document.cookie);
}

let preferenceWrites: Promise<unknown> = Promise.resolve();

function setBrowserAppearance(marker: string, { theme, motion }: Pick<AccountPreferences, "theme" | "motion">) {
  const value = theme || motion ? serializeAccountAppearance(marker, theme, motion, null) : "";
  const maxAge = value ? SESSION_ABSOLUTE_MAX_AGE_SECONDS : 0;
  document.cookie = `${ACCOUNT_APPEARANCE_OVERRIDE_KEY}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax; Secure`;
}

class AccountRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export function changeAccountPreferences(
  changes: Partial<AccountPreferences> | null,
  { preview, browserOnly = false }: { preview?: () => void; browserOnly?: boolean } = {},
) {
  const marker = readAppearanceMarker(document.cookie);
  const appearanceOnly = !!changes && Object.keys(changes).length > 0 &&
    Object.keys(changes).every((key) => key === "theme" || key === "motion");

  const write = preferenceWrites.then(async () => {
    if (readAppearanceMarker(document.cookie) !== marker) throw new Error("Your session changed. Please try again.");
    preview?.();
    try {
      if (!browserOnly) {
        try {
          const preferences = await accountFetch<AccountPreferences>("/api/account/preferences", changes ? {
            method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes),
          } : { method: "DELETE" });
          if (readAppearanceMarker(document.cookie) !== marker) throw new Error("Your session changed. Please try again.");
          const override = readAccountAppearanceOverride(document.cookie);
          if (marker && override) {
            setBrowserAppearance(marker, {
              theme: changes && !("theme" in changes) ? override.theme : null,
              motion: changes && !("motion" in changes) ? override.motion : null,
            });
          }
          notifyOtherTabs(ACCOUNT_PREFERENCES_STORAGE);
          return { preferences, savedToAccount: true };
        } catch (error) {
          const temporaryFailure = error instanceof TypeError || (error instanceof AccountRequestError && error.status >= 500);
          if (!temporaryFailure || !appearanceOnly || !marker) throw error;
        }
      }

      if (!marker || !appearanceOnly || readAppearanceMarker(document.cookie) !== marker) {
        throw new Error("Your browser could not save the appearance preference for this session.");
      }
      setBrowserAppearance(marker, { theme: null, motion: null, ...readAccountAppearanceOverride(document.cookie), ...changes });
      const appearance = currentAccountAppearance();
      notifyOtherTabs(ACCOUNT_PREFERENCES_STORAGE);
      return { preferences: { ...DEFAULT_ACCOUNT_PREFERENCES, ...appearance }, savedToAccount: false };
    } finally {
      window.dispatchEvent(new Event(ACCOUNT_PREFERENCES_EVENT));
    }
  });
  preferenceWrites = write.catch(() => undefined);
  return write;
}

export async function accountFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await secureFetch(url, { cache: "no-store", ...init });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AccountRequestError(body?.error ?? "Your request could not be completed. Try again.", response.status);
  }
  return body as T;
}
