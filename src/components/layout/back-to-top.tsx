"use client";

import { ChevronUp } from "lucide-react";
import type { MouseEvent } from "react";

import { usePageScrollRegion } from "@/hooks/use-page-scroll-region";
import { isMotionEnabled } from "@/lib/motion";
import { ScrollControl } from "./scroll-control";

export function BackToTop({ className }: { className?: string }) {
  const region = usePageScrollRegion();
  const placement = { top: "hidden", middle: "floating", bottom: "docked" } as const;

  const scrollToTop = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    document.getElementById("page-top")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: isMotionEnabled() ? "smooth" : "instant" });
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
  };

  return (
    <ScrollControl placement={placement[region]} edge="bottom" className={className}>
      <a href="#page-top" aria-label="Back to top" title="Back to top" onClick={scrollToTop}>
        <ChevronUp aria-hidden="true" size={22} />
      </a>
    </ScrollControl>
  );
}
