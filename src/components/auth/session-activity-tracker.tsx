"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { signOutUser } from "@/lib/firebase/client";
import { getCsrfRequestHeaders, secureFetch } from "@/lib/security/client-request";
import { ACCOUNT_PREFERENCES_EVENT } from "@/lib/account/appearance";
import { ACCOUNT_SESSION_STORAGE, clearBrowserAccountAppearance, currentAccountAppearance, notifyAccountSessionChanged } from "@/lib/account/client";
import {
  SESSION_INACTIVITY_TIMEOUT_MS,
  SESSION_REFRESH_THROTTLE_MS,
} from "@/lib/security/session";
const ACTIVITY_EVENTS = [
  "click",
  "keydown",
  "mousemove",
  "scroll",
  "touchstart",
] as const;

export function SessionActivityTracker() {
  const pathname = usePathname();
  const onDashboard = Boolean(pathname?.startsWith("/dashboard"));
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRefreshRef = useRef(0);

  useEffect(() => {
    if (!onDashboard) {
      lastRefreshRef.current = 0;
      return;
    }
    let expiring = false;

    const clearTimer = () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };

    const expireSession = async () => {
      if (expiring) return;
      expiring = true;
      try {
        await signOutUser();
      } catch {
        // Ignore client sign-out failures so cookie cleanup still runs.
      }

      try {
        await secureFetch("/api/auth/session", {
          method: "DELETE",
        });
      } catch {
        // Ignore network cleanup failures during timeout handling.
      }

      clearBrowserAccountAppearance();
      notifyAccountSessionChanged();
      if (window.location.pathname.startsWith("/dashboard")) {
        window.location.replace("/login?reason=timeout");
      }
    };

    const resetTimer = () => {
      clearTimer();
      timeoutRef.current = setTimeout(() => {
        void expireSession();
      }, SESSION_INACTIVITY_TIMEOUT_MS);
    };

    const refreshServerSession = async () => {
      const now = Date.now();

      if (!Object.keys(getCsrfRequestHeaders()).length) return;
      if (now - lastRefreshRef.current < SESSION_REFRESH_THROTTLE_MS) {
        return;
      }

      lastRefreshRef.current = now;

      try {
        const before = JSON.stringify(currentAccountAppearance());
        const response = await secureFetch("/api/auth/session", {
          method: "PATCH",
          cache: "no-store",
        });

        if (response.status === 401) {
          await expireSession();
        } else if (response.ok && before !== JSON.stringify(currentAccountAppearance())) {
          window.dispatchEvent(new Event(ACCOUNT_PREFERENCES_EVENT));
        }
      } catch {
        // Ignore refresh failures and rely on the inactivity timeout fallback.
      }
    };

    resetTimer();
    void refreshServerSession();
    const handleActivity = () => {
      resetTimer();
      void refreshServerSession();
    };

    for (const eventName of ACTIVITY_EVENTS) {
      window.addEventListener(eventName, handleActivity);
    }

    return () => {
      clearTimer();

      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, handleActivity);
      }
    };
  }, [onDashboard]);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== ACCOUNT_SESSION_STORAGE) return;
      if (window.location.pathname.startsWith("/dashboard")) window.location.reload();
      else window.dispatchEvent(new Event(ACCOUNT_PREFERENCES_EVENT));
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted && window.location.pathname.startsWith("/dashboard")) window.location.reload();
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  return null;
}
