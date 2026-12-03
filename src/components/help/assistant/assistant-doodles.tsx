"use client";

import { useSyncExternalStore } from "react";

import styles from "./assistant-doodles.module.css";

function subscribeToVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/** Decorative edge marks stay outside the central dialogue/composer space. */
export function AssistantDoodles({ className }: { className?: string }) {
  const active = useSyncExternalStore(subscribeToVisibility, () => !document.hidden, () => false);
  return (
    <div className={`${styles.environment}${className ? ` ${className}` : ""}`} data-active={active} aria-hidden="true">
      <svg className={styles.leftTop} viewBox="0 0 150 150" fill="none" focusable="false">
        <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m62 61 5-17 9 14 18 1-13 12 2 18-15-9-16 7 3-18-12-12Z" />
          <path d="m104 31 4-13m-18 16-7-9m34 17 10-4" />
          <circle cx="31" cy="108" r="3.7" />
          <path d="M85 121q12-22 19-2 12-17 28-4" />
        </g>
      </svg>
      <svg className={styles.rightTop} viewBox="0 0 150 120" fill="none" focusable="false">
        <g stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 34q13-13 22 1 11-17 24-1" />
          <path d="m85 59 26-9 16 40-27 10Z" />
          <path d="m92 65 15-5m-12 12 14-5m-12 13 16-5m-13 12 10-4" />
          <path d="m55 83 1-6m-5 3 8 1" />
          <circle cx="128" cy="25" r="3" />
        </g>
      </svg>
      <svg className={styles.leftBottom} viewBox="0 0 125 150" fill="none" focusable="false">
        <g stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M58 130q-8-28 9-61m-9 38q-23-9-19-26 22 3 19 26Zm4-15q-3-27 18-32 9 17-18 32Z" />
          <path d="M43 130q20 7 38-2M73 39q6-9 13-2" />
          <path d="m33 34-4-7m-3 15-9-2" />
        </g>
      </svg>
      <svg className={styles.rightBottom} viewBox="0 0 160 160" fill="none" focusable="false">
        <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M31 58q29-22 46 1t44 2" />
          <path d="m65 102 4-11 5 9 11 3-9 6-1 11-7-8-11-1Z" />
          <path d="m113 122 12-8m-8 20 14-1" />
          <circle cx="31" cy="131" r="2.5" />
        </g>
      </svg>
    </div>
  );
}
