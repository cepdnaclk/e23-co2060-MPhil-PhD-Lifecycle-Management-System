"use client";

import { useEffect } from "react";
import { syncMotionPreference } from "@/lib/motion";

export function MotionSync() {
  useEffect(syncMotionPreference, []);
  return null;
}
