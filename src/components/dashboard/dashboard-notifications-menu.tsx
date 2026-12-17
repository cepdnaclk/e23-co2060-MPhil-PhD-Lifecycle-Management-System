"use client";

import { LoadingStatus, SkeletonRows } from "@/components/dashboard/dashboard-skeletons";
import { secureFetch } from "@/lib/security/client-request";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell } from "lucide-react";
import { DashboardEmptyState } from "@/components/dashboard/dashboard-empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Card } from "@/components/ui/card";
import { readAppearanceMarker } from "@/lib/account/appearance";
import { messageFetch, useMessagePolling } from "@/lib/messages/client";
import { MESSAGE_PAGE_PATH, type MessageNotice } from "@/lib/messages/contract";

type DashboardNotification = {
  id: string;
  event: string;
  title: string;
  message: string;
  actionUrl?: string | null;
  isRead: boolean;
  createdAt: string | Date;
};

type NotificationsResponse = {
  notifications?: DashboardNotification[];
  unreadCount?: number;
  error?: string;
};

function formatNotificationDate(value: string | Date) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function getEventLabel(event: string) {
  return event.replaceAll("_", " ").toLowerCase();
}

function DashboardMessageNotices() {
  const [notices, setNotices] = useState<MessageNotice[]>([]);
  const refresh = useCallback(async (signal: AbortSignal) => {
    const session = readAppearanceMarker(document.cookie);
    if (!session) { setNotices([]); return; }
    try {
      const payload = await messageFetch<{ notices: MessageNotice[] }>("/notices", undefined, { signal });
      if (!signal.aborted) setNotices(session === readAppearanceMarker(document.cookie) ? payload.notices.slice(0, 5) : []);
    } catch (error) {
      if (!signal.aborted) setNotices([]);
      throw error;
    }
  }, []);
  useMessagePolling(refresh, 20_000);
  if (!notices.length) return null;
  return (
    <section aria-labelledby="dashboard-message-notices" className="rounded-md border p-3">
      <h3 id="dashboard-message-notices" className="text-sm font-semibold">Message notices</h3>
      <ul className="mt-1 divide-y">
        {notices.map((notice) => <li key={notice.revision}>
          <a href={`${MESSAGE_PAGE_PATH}?conversation=${encodeURIComponent(notice.conversationId)}`}
            className="flex flex-wrap items-center justify-between gap-1 rounded px-1 py-2 text-sm underline decoration-transparent hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring">
            {notice.kind === "MEMBERSHIP" ? "Group membership update" : "New message"}
            <time dateTime={notice.createdAt} className="text-xs text-muted-foreground">{formatNotificationDate(notice.createdAt)}</time>
          </a>
        </li>)}
      </ul>
    </section>
  );
}

export function DashboardNotificationsMenu({ trigger }: { trigger?: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isMarkingRead, setIsMarkingRead] = useState(false);
  const [notifications, setNotifications] = useState<DashboardNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const visibleUnreadCount = useMemo(
    () => unreadCount || notifications.filter((notification) => !notification.isRead).length,
    [notifications, unreadCount],
  );

  const loadNotifications = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await secureFetch("/api/notifications?limit=8", {
        credentials: "include",
      });
      const payload = (await response.json()) as NotificationsResponse;

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to load notifications.");
      }

      const nextNotifications = payload.notifications ?? [];

      setNotifications(nextNotifications);
      setUnreadCount(
        payload.unreadCount ??
          nextNotifications.filter((notification) => !notification.isRead).length,
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load notifications.");
      setNotifications([]);
      setUnreadCount(0);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function markAllRead() {
    setIsMarkingRead(true);
    setError(null);

    try {
      const response = await secureFetch("/api/notifications", {
        method: "PATCH",
        credentials: "include",
      });
      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to mark notifications as read.");
      }

      setNotifications((current) =>
        current.map((notification) => ({
          ...notification,
          isRead: true,
        })),
      );
      setUnreadCount(0);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update notifications.");
    } finally {
      setIsMarkingRead(false);
    }
  }

  return (
    <Sheet open={isOpen} onOpenChange={(open) => {
      setIsOpen(open);
      if (open) void loadNotifications();
    }}>
      <SheetTrigger asChild>
        {trigger || (
          <Button variant="outline" className="relative" aria-label="Notifications">
            <Bell className="h-4 w-4" />
            {visibleUnreadCount > 0 && (
              <Badge variant="destructive" className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full p-0">
                {visibleUnreadCount}
              </Badge>
            )}
          </Button>
        )}
      </SheetTrigger>
      <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto overscroll-contain p-4 pt-10 [overflow-wrap:anywhere] sm:max-w-md sm:px-6">
        <SheetHeader className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b pb-4 text-left">
          <div className="min-w-0 space-y-1">
            <SheetTitle>Notifications</SheetTitle>
            <SheetDescription>Recent alerts and workflow updates</SheetDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void markAllRead()}
            disabled={visibleUnreadCount === 0 || isMarkingRead}
          >
            {isMarkingRead ? "Saving..." : "Mark all read"}
          </Button>
        </SheetHeader>
        {isOpen && <DashboardMessageNotices />}

        {error ? (
          <div className="mt-4 rounded-md bg-destructive/15 p-3 text-sm text-destructive-foreground dark:bg-destructive">
            {error}
          </div>
        ) : null}

        {isLoading ? (
          <LoadingStatus label="Loading notifications" className="mt-4">
            <SkeletonRows />
          </LoadingStatus>
        ) : notifications.length === 0 ? (
          <DashboardEmptyState
            artwork="notifications"
            title="No notifications yet"
            description="Workflow alerts will appear here."
            className="flex-1"
          />
        ) : (
          <div className="mt-2">
            <div className="flex flex-col gap-3">
              {notifications.map((notification) => (
                <Card
                  key={notification.id}
                  className={`flex flex-col gap-2 p-4 transition-colors ${
                    notification.isRead ? "bg-muted/40 dark:bg-surface-inset" : "bg-card"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {!notification.isRead && (
                      <span className="mt-1.5 flex h-2 w-2 shrink-0 rounded-full bg-primary" />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-medium leading-none">
                        {notification.title}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {notification.message}
                      </p>
                      {notification.actionUrl?.match(/^\/dashboard\/calendar\?date=\d{4}-\d{2}-\d{2}$/) && (
                        <a href={notification.actionUrl} className="text-sm font-medium text-primary underline">Open calendar</a>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-2 text-xs text-muted-foreground">
                        <Badge variant="secondary" className="font-normal">
                          {getEventLabel(notification.event)}
                        </Badge>
                        <span>{formatNotificationDate(notification.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
