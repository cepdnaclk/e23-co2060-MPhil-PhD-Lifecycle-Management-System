"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clearBrowserAccountAppearance, notifyAccountSessionChanged } from "@/lib/account/client";
import { signOutUser } from "@/lib/firebase/client";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { Button } from "@/components/ui/button";
import { getCsrfRequestHeaders, secureFetch } from "@/lib/security/client-request";
import { AUTH_COMPLETION_PATHS } from "@/lib/auth/email-actions";

export default function LogoutPage() {
  const started = useRef(false);
  const [error, setError] = useState(false);

  const performLogout = useCallback(async () => {
    setError(false);
    try {
      if (Object.keys(getCsrfRequestHeaders()).length) {
        const response = await secureFetch("/api/auth/session", { method: "DELETE", credentials: "include" });
        if (!response.ok) throw new Error("Session cleanup failed.");
      }
      await signOutUser();
      clearBrowserAccountAppearance();
      notifyAccountSessionChanged();
      const passwordChanged = new URLSearchParams(window.location.search).get("passwordChanged") === "1";
      window.location.replace(passwordChanged ? AUTH_COMPLETION_PATHS.reset : "/");
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void performLogout();
  }, [performLogout]);

  if (error) return (
    <main className="mx-auto grid min-h-[50vh] max-w-md content-center gap-4 p-6">
      <h1 className="text-xl font-semibold">Sign out</h1>
      <p role="alert">Your session could not be fully closed. Check your connection and try again.</p>
      <Button className="justify-self-start" onClick={() => void performLogout()}>Try again</Button>
    </main>
  );
  return <LoadingScreen message="Signing you out…" />;
}
