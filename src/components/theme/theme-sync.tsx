"use client";

import { useEffect } from "react";
import { syncThemePreference } from "@/lib/theme";

export function ThemeSync() {
  useEffect(syncThemePreference, []);
  return null;
}
