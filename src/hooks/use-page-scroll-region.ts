"use client";

import { useEffect, useState } from "react";

export function usePageScrollRegion() {
  const [region, setRegion] = useState<"top" | "middle" | "bottom">("top");

  useEffect(() => {
    const root = document.scrollingElement ?? document.documentElement;
    let frameId = 0;

    function updateRegion() {
      frameId = 0;
      const lastScrollY = root.scrollHeight - root.clientHeight;
      const scrollY = Math.max(0, window.scrollY);

      setRegion((current) => {
        if (scrollY <= 1) return "top";
        if (scrollY >= lastScrollY - 1) return "bottom";
        if (scrollY > 88 || current !== "top") return "middle";
        return "top";
      });
    }

    function scheduleUpdate() {
      if (!frameId) frameId = window.requestAnimationFrame(updateRegion);
    }

    updateRegion();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(scheduleUpdate);
    observer?.observe(document.body);
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);

    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.cancelAnimationFrame(frameId);
    };
  }, []);

  return region;
}
