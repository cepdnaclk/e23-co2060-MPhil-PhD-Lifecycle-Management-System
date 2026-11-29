"use client";

import { Pause, Play } from "lucide-react";
import { isMotionEnabled, setMotionPreference } from "@/lib/motion";
import styles from "@/components/theme/theme-toggle.module.css";
import { useMotionEnabled } from "./use-motion-enabled";

export function MotionToggle() {
  const enabled = useMotionEnabled();

  return (
    <button
      type="button"
      className={styles.toggle}
      aria-label="Animations"
      aria-pressed={enabled}
      title={enabled ? "Turn off animations" : "Turn on animations"}
      onClick={() => setMotionPreference(isMotionEnabled() ? "off" : "on")}
    >
      {enabled ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
    </button>
  );
}
