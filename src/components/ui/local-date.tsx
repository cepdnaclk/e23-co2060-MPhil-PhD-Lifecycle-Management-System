"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const client = () => true;
const server = () => false;

// The server and the first client render must agree even across locales and time zones.
export function LocalDate({ value, withTime = false }: { value: string | Date; withTime?: boolean }) {
  const hydrated = useSyncExternalStore(subscribe, client, server);
  const date = new Date(value);
  const iso = date.toISOString();
  const fallback = withTime ? iso.slice(0, 16).replace("T", " ") + " UTC" : iso.slice(0, 10);
  return (
    <time dateTime={iso}>
      {hydrated ? (withTime ? date.toLocaleString() : date.toLocaleDateString()) : fallback}
    </time>
  );
}
