"use client";

import { createContext, useContext, useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";

import { usePageScrollRegion } from "@/hooks/use-page-scroll-region";
import { cn } from "@/lib/utils";
import { ScrollControl } from "./scroll-control";
import styles from "./scroll-aware-header.module.css";

type ScrollAwareHeaderProps = HTMLAttributes<HTMLElement> & {
  pinned?: boolean;
};

const FloatingHeaderContext = createContext(false);

export function FloatingHeaderControl({ children, className, order }: {
  children: ReactNode;
  className?: string;
  order?: number;
}) {
  const floating = useContext(FloatingHeaderContext);

  return (
    <ScrollControl placement={floating ? "floating" : "docked"} edge="top" order={order} className={className}>
      {children}
    </ScrollControl>
  );
}

export function ScrollAwareHeader({
  className,
  pinned = false,
  children,
  ...props
}: ScrollAwareHeaderProps) {
  const [isVisible, setIsVisible] = useState(true);
  const previousScrollY = useRef(0);
  const header = useRef<HTMLElement>(null);
  const region = usePageScrollRegion();

  useEffect(() => {
    const element = header.current;
    if (!element) return;

    function updateHeight() {
      if (element) element.style.setProperty("--scroll-header-height", `${element.offsetHeight}px`);
    }

    updateHeight();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(updateHeight);
    observer?.observe(element);
    return () => observer?.disconnect();
  }, []);

  useEffect(() => {
    if (pinned) {
      setIsVisible(true);
      return;
    }

    let frameId = 0;

    const updateVisibility = () => {
      const currentScrollY = Math.max(window.scrollY, 0);
      const movement = currentScrollY - previousScrollY.current;

      if (currentScrollY <= 16 || movement < -2) {
        setIsVisible(true);
      } else if (currentScrollY > 88 && movement > 3) {
        setIsVisible(false);
      }

      previousScrollY.current = currentScrollY;
      frameId = 0;
    };

    const onScroll = () => {
      if (!frameId) frameId = window.requestAnimationFrame(updateVisibility);
    };

    previousScrollY.current = Math.max(window.scrollY, 0);
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, [pinned]);

  return (
    <header
      ref={header}
      id="page-top"
      tabIndex={-1}
      data-scroll-aware-header
      data-visible={isVisible}
      className={cn(styles.header, className)}
      {...props}
    >
      <FloatingHeaderContext.Provider value={region !== "top"}>{children}</FloatingHeaderContext.Provider>
    </header>
  );
}
