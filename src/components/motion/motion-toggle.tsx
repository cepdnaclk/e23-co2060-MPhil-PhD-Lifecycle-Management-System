"use client";

import { Pause, Play } from "lucide-react";
import { useState } from "react";
import { isMotionEnabled, previewAccountMotion, setMotionPreference } from "@/lib/motion";
import { changeAccountPreferences, currentAccountAppearance } from "@/lib/account/client";
import styles from "@/components/theme/theme-toggle.module.css";
import { useMotionEnabled } from "./use-motion-enabled";

export function MotionToggle() {
  const enabled = useMotionEnabled();
  const [status, setStatus] = useState("");

  function toggle() {
    const next = isMotionEnabled() ? "off" : "on";
    setStatus("");
    if (!currentAccountAppearance()) {
      setMotionPreference(next);
      return;
    }
    const motion = next === "on" ? "ON" : "OFF";
    void changeAccountPreferences({ motion }, { preview: () => previewAccountMotion(motion) })
      .then(({ savedToAccount }) => {
        if (!savedToAccount) setStatus("Motion changed in this browser. Account sync is unavailable.");
      })
      .catch(() => setStatus("The motion preference could not be saved. Try again."));
  }

  return (
    <>
    <button
      type="button"
      className={styles.toggle}
      aria-label="Animations"
      aria-pressed={enabled}
      title={enabled ? "Turn off animations" : "Turn on animations"}
      onClick={toggle}
    >
      {enabled ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
    </button>
    {status && <span className="sr-only" role="alert">{status}</span>}
    </>
  );
}
