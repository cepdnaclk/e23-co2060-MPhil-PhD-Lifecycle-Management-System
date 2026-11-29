"use client";

import { useSyncExternalStore } from "react";
import { isMotionEnabled } from "@/lib/motion";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-motion"],
  });
  return () => observer.disconnect();
}

export function useMotionEnabled() {
  return useSyncExternalStore(subscribe, isMotionEnabled, () => false);
}
