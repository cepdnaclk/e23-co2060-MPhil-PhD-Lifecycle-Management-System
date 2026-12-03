"use client";

import { useEffect, useState } from "react";

/** Follow the visible area when a mobile keyboard reduces it, without moving the page. */
export function useAssistantViewport(open: boolean) {
  const [viewport, setViewport] = useState<{ height: number; top: number } | null>(null);
  const [visible, setVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const motion = () => setReducedMotion(media?.matches ?? false);
    const visibility = () => setVisible(document.visibilityState !== "hidden");
    motion();
    visibility();
    media?.addEventListener("change", motion);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      media?.removeEventListener("change", motion);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const visual = window.visualViewport;
    const measure = () => setViewport({ height: visual?.height ?? window.innerHeight, top: visual?.offsetTop ?? 0 });
    measure();
    window.addEventListener("resize", measure);
    visual?.addEventListener("resize", measure);
    visual?.addEventListener("scroll", measure);
    return () => {
      window.removeEventListener("resize", measure);
      visual?.removeEventListener("resize", measure);
      visual?.removeEventListener("scroll", measure);
    };
  }, [open]);

  return { viewport, visible, reducedMotion };
}
