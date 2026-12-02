"use client";

import { useCallback, useEffect, useState } from "react";
import { ACCOUNT_PREFERENCES_EVENT, readAppearanceMarker } from "@/lib/account/appearance";
import { ACCOUNT_SESSION_STORAGE } from "@/lib/account/client";
import { messageFetch, useMessagePolling } from "@/lib/messages/client";

export function DashboardMessagesBadge() {
  const [unreadFor, setUnreadFor] = useState<string | null>(null);
  const refresh = useCallback(async (signal: AbortSignal) => {
    const marker = readAppearanceMarker(document.cookie);
    if (!marker) return;
    try {
      const { hasUnread } = await messageFetch<{ hasUnread: boolean }>("/unread", undefined, { signal });
      if (!signal.aborted && marker === readAppearanceMarker(document.cookie)) setUnreadFor(hasUnread ? marker : null);
    } catch (error) {
      if (!signal.aborted) setUnreadFor(null);
      throw error;
    }
  }, []);
  useMessagePolling(refresh, 30_000);

  useEffect(() => {
    const clearOldAccount = () => setUnreadFor((marker) => marker === readAppearanceMarker(document.cookie) ? marker : null);
    const onStorage = (event: StorageEvent) => {
      if (event.key === ACCOUNT_SESSION_STORAGE) clearOldAccount();
    };
    window.addEventListener(ACCOUNT_PREFERENCES_EVENT, clearOldAccount);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(ACCOUNT_PREFERENCES_EVENT, clearOldAccount);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  if (!unreadFor) return null;
  return (
    <>
      <span className="absolute right-2 top-2 size-2 rounded-full bg-current" aria-hidden="true" />
      <span className="sr-only">Unread messages</span>
    </>
  );
}
