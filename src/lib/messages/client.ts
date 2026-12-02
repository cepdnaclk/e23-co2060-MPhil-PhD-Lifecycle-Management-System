"use client";

import { useEffect } from "react";
import { secureFetch } from "@/lib/security/client-request";
import { MESSAGE_VIEWER_HEADER, type MessagingChange } from "./contract";

export const MESSAGES_REFRESH_EVENT = "pgsms:messages-refresh";
export const MESSAGES_CHANGE_EVENT = "pgsms:messages-change";
type ChangePage = { revision: string; changes: MessagingChange[]; reset: boolean; more: boolean };

export class MessageRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function messageFetch<T>(path: string, viewerId?: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (viewerId) headers.set(MESSAGE_VIEWER_HEADER, viewerId);
  const timeout = AbortSignal.timeout(12_000);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  const response = await secureFetch(`/api/messages${path}`, { ...options, signal, headers, cache: "no-store" });
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new MessageRequestError(body?.error ?? "Messages are temporarily unavailable.", response.status);
  }
  return body as T;
}

export function useMessagingChanges(viewerId: string, onSessionEnd: () => void) {
  useEffect(() => {
    let cursor: string | undefined;
    let controller: AbortController | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    let failures = 0;
    const run = async () => {
      if (disposed || document.hidden || controller) return;
      clearTimeout(retry);
      const request = new AbortController();
      controller = request;
      try {
        while (!request.signal.aborted) {
          const initial = cursor === undefined;
          const query = initial ? "" : `?after=${cursor}&wait=1`;
          const page = await messageFetch<ChangePage>(`/changes${query}`, viewerId, { signal: request.signal });
          if (request.signal.aborted) return;
          cursor = page.revision;
          failures = 0;
          if (page.reset || page.changes.length) {
            if (!initial || page.changes.length) {
              window.dispatchEvent(new CustomEvent(MESSAGES_CHANGE_EVENT, { detail: page }));
            }
            window.dispatchEvent(new Event(MESSAGES_REFRESH_EVENT));
          }
        }
      } catch (error) {
        if (request.signal.aborted) return;
        if (error instanceof MessageRequestError && error.status === 401) onSessionEnd();
        else retry = setTimeout(run, Math.min(45_000, 1_000 * 2 ** ++failures));
      } finally {
        controller = undefined;
        if (!disposed && request.signal.aborted && !document.hidden) void run();
      }
    };
    const onVisibility = () => {
      if (document.hidden) { clearTimeout(retry); controller?.abort(); }
      else void run();
    };
    void run();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", run);
    return () => {
      disposed = true;
      clearTimeout(retry);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", run);
    };
  }, [viewerId, onSessionEnd]);
}

export function useMessagePolling(
  task: (signal: AbortSignal) => Promise<void>,
  interval: number,
  refreshOnChange = true,
) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let active = true;
    let request: AbortController | undefined;
    let queued = false;

    const run = async () => {
      clearTimeout(timer);
      if (!active || document.hidden) return;
      if (request) { queued = true; return; }
      const controller = new AbortController();
      request = controller;
      try {
        await task(controller.signal);
        failures = 0;
      } catch {
        if (!controller.signal.aborted) failures += 1;
      } finally {
        request = undefined;
        if (active && !document.hidden) {
          const delay = queued && !failures ? 0 : Math.min(60_000, interval * 2 ** Math.min(failures, 4));
          queued = false;
          timer = setTimeout(run, delay);
        }
      }
    };

    const onVisible = () => {
      if (document.hidden) {
        clearTimeout(timer);
        request?.abort();
      } else {
        void run();
      }
    };
    void run();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", run);
    if (refreshOnChange) window.addEventListener(MESSAGES_REFRESH_EVENT, run);
    return () => {
      active = false;
      clearTimeout(timer);
      request?.abort();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", run);
      window.removeEventListener(MESSAGES_REFRESH_EVENT, run);
    };
  }, [interval, refreshOnChange, task]);
}
