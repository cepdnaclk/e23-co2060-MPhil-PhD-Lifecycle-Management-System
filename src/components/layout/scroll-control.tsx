"use client";

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { useMotionEnabled } from "@/components/motion/use-motion-enabled";
import styles from "./scroll-control.module.css";

type ScrollControlProps = {
  children: ReactNode;
  placement: "docked" | "floating" | "hidden";
  edge: "top" | "bottom";
  order?: number;
  className?: string;
};

export function ScrollControl({ children, placement, edge, order = 0, className }: ScrollControlProps) {
  const control = useRef<HTMLDivElement>(null);
  const animation = useRef<Animation | null>(null);
  const motionEnabled = useMotionEnabled();

  useLayoutEffect(() => {
    const element = control.current;
    if (!element) return;

    if (!motionEnabled || !element.animate) {
      animation.current?.cancel();
      animation.current = null;
      element.dataset.placement = placement;
      return;
    }

    if (element.dataset.placement === placement) return;

    const previousPlacement = element.dataset.placement;
    const wasAnimating = animation.current?.playState === "running";
    const start = element.getBoundingClientRect();
    const startOpacity = Number(getComputedStyle(element).opacity || 1);
    animation.current?.cancel();
    animation.current = null;

    // Measure both positions in the same frame while keeping the control and its focus in the DOM.
    element.dataset.placement = placement;

    const end = element.getBoundingClientRect();
    const startY = previousPlacement === "hidden" && !wasAnimating
      ? start.top + 24
      : Math.max(-start.height, start.top);
    const endY = end.top + (placement === "hidden" ? 24 : 0);
    const dockedAtStart = previousPlacement === "docked";
    const dockedAtEnd = placement === "docked";
    // Keep the path reversible and bend header controls below the navigation links.
    const bendTowardStart = edge === "top" ? dockedAtStart : dockedAtEnd;
    const bendX = start.left + (bendTowardStart ? 0.16 : 0.84) * (end.left - start.left);
    const bendY = edge === "top"
      ? Math.max(startY, endY) + 12
      : dockedAtStart ? startY : dockedAtEnd ? endY : (startY + endY) / 2;
    const endOpacity = placement === "hidden" ? 0 : 1;

    animation.current = element.animate(Array.from({ length: 13 }, (_, index) => {
      const t = index / 12;
      const u = 1 - t;
      const x = u * u * start.left + 2 * u * t * bendX + t * t * end.left;
      const y = u * u * startY + 2 * u * t * bendY + t * t * endY;

      return {
        transform: `translate(${x - end.left}px, ${y - end.top}px)`,
        opacity: startOpacity * u + endOpacity * t,
        visibility: "visible",
      };
    }), {
      duration: previousPlacement === "hidden" || placement === "hidden" ? 360 : 560,
      easing: "cubic-bezier(0.45, 0, 0.2, 1)",
    });
  }, [edge, motionEnabled, placement]);

  useEffect(() => () => animation.current?.cancel(), []);

  return (
    <div className={cn(styles.slot, className)}>
      <div
        ref={control}
        className={cn(styles.control, styles[edge])}
        data-scroll-control={edge}
        data-placement={edge === "bottom" ? "hidden" : "docked"}
        style={{ "--control-order": order } as CSSProperties}
        inert={placement === "hidden"}
      >
        {children}
      </div>
    </div>
  );
}
