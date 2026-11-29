"use client";

import React from "react";
import { Loader } from "@/components/ui/loader";

export function LoadingScreen({ message = "Loading PGSMS…" }: { message?: string }) {
  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-background/95 px-6 backdrop-blur-sm dark:bg-surface-header"
      role="status"
      aria-live="polite"
      aria-label={message}
    >
      <div className="flex flex-col items-center text-center">
        <Loader />
        <p className="mt-5 text-sm font-semibold text-foreground">{message}</p>
        <p className="mt-1 text-xs text-muted-foreground">Please wait a moment.</p>
      </div>
    </div>
  );
}
