"use client";

import { ChevronUp } from "lucide-react";
import type { MouseEvent } from "react";

import styles from "@/app/home-page.module.css";

export function HomeScrollToTop() {
  const scrollToTop = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
  };

  return (
    <a
      href="#main-content"
      className={styles.backToTop}
      aria-label="Back to top"
      onClick={scrollToTop}
    >
      <ChevronUp aria-hidden="true" size={22} />
    </a>
  );
}
