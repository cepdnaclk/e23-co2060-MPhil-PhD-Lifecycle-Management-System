"use client";

import { LoadingStatus, SkeletonRows } from "@/components/dashboard/dashboard-skeletons";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, ChevronRight, CirclePlus, MessageCircle, Pin, Search, UsersRound, VolumeX } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ACCOUNT_PREFERENCES_EVENT, readAppearanceMarker } from "@/lib/account/appearance";
import { ACCOUNT_SESSION_STORAGE } from "@/lib/account/client";
import { messageFetch, MessageRequestError, MESSAGES_REFRESH_EVENT, useMessagePolling, useMessagingChanges } from "@/lib/messages/client";
import { conversationName, MESSAGE_PAGE_PATH, MESSAGE_SEARCH_MIN, type Conversation, type ConversationPreferences, type ConversationSummary, type InboxPage, type MessageAttachment, type MessageNotice, type MessagePage, type MessageRecipient } from "@/lib/messages/contract";
import { cn } from "@/lib/utils";
import type { AppUserRole } from "@/types/auth";
import { fileUrl } from "./attachments";
import { ChatAvatar } from "./chat-avatar";
import { canCreateChatGroup, CreateGroupForm } from "./group-controls";
import { MessageThread } from "./message-thread";
import { PeoplePicker } from "./people-picker";

const inboxDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const inboxTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const filters = ["All", "Unread", "Groups", "Archived"] as const;
type Filter = (typeof filters)[number];
type ErrorHandler = (error: unknown, fallback: string) => string;
type MediaOptions = { filesEnabled: boolean; voiceEnabled: boolean };
type NewChatMode = "people" | "group" | null;

function timeLabel(timestamp: string) {
  const date = new Date(timestamp);
  return date.toDateString() === new Date().toDateString() ? inboxTime.format(date) : inboxDate.format(date);
}

export function MessagingWorkspace({ viewerId, viewerRole, sessionMarker, initialConversation, ...media }: MediaOptions & {
  viewerId: string; viewerRole: AppUserRole; sessionMarker: string; initialConversation?: string;
}) {
  const [sessionEnded, setSessionEnded] = useState(false);
  useEffect(() => {
    const checkSession = () => {
      if (readAppearanceMarker(document.cookie) !== sessionMarker) setSessionEnded(true);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === ACCOUNT_SESSION_STORAGE) checkSession();
    };
    checkSession();
    document.addEventListener("visibilitychange", checkSession);
    window.addEventListener(ACCOUNT_PREFERENCES_EVENT, checkSession);
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", checkSession);
    return () => {
      document.removeEventListener("visibilitychange", checkSession);
      window.removeEventListener(ACCOUNT_PREFERENCES_EVENT, checkSession);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", checkSession);
    };
  }, [sessionMarker]);

  const handleError = useCallback<ErrorHandler>((error, fallback) => {
    if (!(error instanceof MessageRequestError)) return fallback;
    if (error.status === 401) setSessionEnded(true);
    return error.message;
  }, []);
  const endSession = useCallback(() => setSessionEnded(true), []);

  return (
    <div className="mx-auto w-full max-w-[85rem] py-4 pl-3 pr-[3.5rem] sm:py-6 sm:pl-5 sm:pr-[4.25rem]">
      <h1 className="mb-3 text-2xl font-semibold tracking-tight sm:mb-4 sm:text-3xl">Messages</h1>
      {sessionEnded ? <p role="status">Your session has changed. <a className="underline" href={"/login?next=" + encodeURIComponent(MESSAGE_PAGE_PATH)}>Sign in to open Messages.</a></p>
        : <Inbox viewerId={viewerId} viewerRole={viewerRole} handleError={handleError} endSession={endSession} initialConversation={initialConversation} {...media} />}
    </div>
  );
}

function Inbox({ viewerId, viewerRole, handleError, endSession, initialConversation, ...media }: MediaOptions & {
  viewerId: string; viewerRole: AppUserRole; handleError: ErrorHandler; endSession: () => void; initialConversation?: string;
}) {
  const [inbox, setInbox] = useState<(InboxPage & { query: string }) | null>(null);
  const [older, setOlder] = useState<(InboxPage & { query: string }) | null>(null);
  const [error, setError] = useState("");
  const [olderError, setOlderError] = useState("");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [selected, setSelected] = useState<ConversationSummary | null>(null);
  const [drafts, setDrafts] = useState<Record<string, MessageDraft>>({});
  const [filter, setFilter] = useState<Filter>("All");
  const [name, setName] = useState("");
  const [searchName, setSearchName] = useState("");
  const [dialog, setDialog] = useState<NewChatMode>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [entryResume, setEntryResume] = useState<number>();
  const [notices, setNotices] = useState<MessageNotice[]>([]);
  const [onlinePeers, setOnlinePeers] = useState<Set<string> | null>(null);
  const [actionError, setActionError] = useState("");
  const [savingPreferences, setSavingPreferences] = useState(false);
  const lastSource = useRef<HTMLButtonElement | null>(null);
  const focusInbox = useRef(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const threadArea = useRef<HTMLDivElement>(null);
  const resume = useRef(new Map<string, number>());
  const openedChat = useRef(false);

  useEffect(() => {
    const nameToSearch = name.trim();
    const timer = setTimeout(() => setSearchName(nameToSearch.length >= MESSAGE_SEARCH_MIN ? nameToSearch : ""), 350);
    return () => clearTimeout(timer);
  }, [name]);
  const query = new URLSearchParams({ archived: String(filter === "Archived"), view: filter.toLowerCase() });
  if (searchName) query.set("name", searchName);
  const queryString = query.toString();
  useMessagingChanges(viewerId, endSession);

  const activity = useCallback(async (signal: AbortSignal) => {
    try {
      const result = await messageFetch<{ onlinePeers: string[] }>("/presence", viewerId, { method: "POST", signal });
      if (!signal.aborted) setOnlinePeers(new Set(result.onlinePeers));
    } catch (caught) {
      if (!signal.aborted) { setOnlinePeers(null); handleError(caught, "Could not update online indicators."); }
      throw caught;
    }
  }, [handleError, viewerId]);
  useMessagePolling(activity, 25_000, false);

  const refresh = useCallback(async (signal: AbortSignal) => {
    try {
      const page = await messageFetch<InboxPage>("?" + queryString, viewerId, { signal });
      if (!signal.aborted) {
        setInbox({ ...page, query: queryString });
        setError("");
      }
    } catch (caught) {
      if (!signal.aborted) setError(handleError(caught, "Chats disconnected. Reconnecting…"));
      throw caught;
    }
  }, [viewerId, handleError, queryString]);
  const refreshNotices = useCallback(async (signal: AbortSignal) => {
    const page = await messageFetch<{ notices: MessageNotice[] }>("/notices", viewerId, { signal });
    if (!signal.aborted) setNotices(page.notices);
  }, [viewerId]);
  useMessagePolling(refresh, 20_000);
  useMessagePolling(refreshNotices, 45_000);

  const openById = useCallback(async (id: string, signal?: AbortSignal) => {
    try {
      const thread = await messageFetch<MessagePage>("/" + id, viewerId, { signal });
      if (!signal?.aborted) {
        setEntryResume(resume.current.get(id));
        setSelected(thread.group ? { id, group: thread.group } : { id, peer: thread.peer });
        setActionError("");
      }
    } catch (caught) {
      if (!signal?.aborted) setActionError(handleError(caught, "Could not open the conversation."));
    }
  }, [viewerId, handleError]);
  useEffect(() => {
    if (!initialConversation) return;
    const controller = new AbortController();
    void openById(initialConversation, controller.signal);
    return () => controller.abort();
  }, [initialConversation, openById]);

  useEffect(() => {
    if (selected || !focusInbox.current) return;
    focusInbox.current = false;
    if (lastSource.current?.isConnected) lastSource.current.focus();
    else addButton.current?.focus();
  }, [selected]);

  const first = inbox?.query === queryString ? inbox : null;
  const subsequent = older?.query === queryString ? older : null;
  const cursor = subsequent ? subsequent.older : first?.older;
  const latest = first?.conversations ?? [];
  const conversationList = [...latest, ...(subsequent?.conversations ?? []).filter((entry) => !latest.some(({ id }) => id === entry.id))];
  const term = name.trim().toLocaleLowerCase();
  const conversations = term ? conversationList.filter((entry) => conversationName(entry).toLocaleLowerCase().includes(term)) : conversationList;
  const selectedConversation = conversationList.find((entry) => entry.id === selected?.id);

  function changeFilter(next: Filter) {
    setFilter(next);
    setOlder(null);
    setOlderError("");
  }

  async function loadOlder() {
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError("");
    try {
      const page = await messageFetch<InboxPage>("?" + queryString + "&before=" + encodeURIComponent(cursor), viewerId);
      setOlder((current) => ({
        conversations: [...new Map([...(current?.query === queryString ? current.conversations : []), ...page.conversations].map((item) => [item.id, item])).values()],
        older: page.older, query: queryString,
      }));
    } catch (caught) {
      setOlderError(handleError(caught, "Could not load older chats."));
    } finally {
      setLoadingOlder(false);
    }
  }

  function beginDialog(mode: NewChatMode) {
    setStartError("");
    setDialog(mode);
  }

  function select(conversation: ConversationSummary, source: HTMLButtonElement | null) {
    lastSource.current = source;
    setEntryResume(resume.current.get(conversation.id));
    setActionError("");
    setSelected(conversation);
  }

  function finishStart(conversation: ConversationSummary) {
    changeFilter("All");
    setName("");
    setSearchName("");
    openedChat.current = true;
    setDialog(null);
    select(conversation, addButton.current);
    window.dispatchEvent(new Event(MESSAGES_REFRESH_EVENT));
  }

  async function start(person: MessageRecipient) {
    if (starting) return;
    setStarting(true);
    setStartError("");
    try {
      finishStart(await messageFetch<ConversationSummary>("", viewerId, { method: "POST", body: JSON.stringify({ recipientId: person.id }) }));
    } catch (caught) {
      setStartError(handleError(caught, "Could not start the chat."));
    } finally {
      setStarting(false);
    }
  }

  async function savePreference(change: Partial<ConversationPreferences>) {
    if (!selected || savingPreferences) return;
    setSavingPreferences(true);
    setActionError("");
    try {
      await messageFetch("/" + selected.id + "/preferences", viewerId, { method: "PATCH", body: JSON.stringify(change) });
      setOlder(null);
      if (change.archived !== undefined || change.manualUnread) { focusInbox.current = true; setSelected(null); }
      window.dispatchEvent(new Event(MESSAGES_REFRESH_EVENT));
    } catch (caught) {
      setActionError(handleError(caught, "Could not update the conversation."));
    } finally {
      setSavingPreferences(false);
    }
  }

  const updateDraft = useCallback((id: string, draft: MessageDraft | null) => {
    setDrafts((current) => {
      const next = { ...current };
      if (draft) next[id] = draft;
      else delete next[id];
      return next;
    });
  }, []);

  const remember = useCallback((id: string, sequence: number | null) => {
    if (sequence !== null) resume.current.set(id, sequence);
    else resume.current.delete(id);
  }, []);
  const selectedOnline = onlinePeers && selected?.peer?.isAvailable && (selectedConversation || "updatedAt" in selected || onlinePeers.has(selected.peer.id))
    ? onlinePeers.has(selected.peer.id) : undefined;

  return (
    <div ref={threadArea} className="grid h-[calc(100dvh-14rem)] min-h-72 grid-rows-[minmax(0,1fr)] gap-3 sm:h-[calc(100dvh-13rem)] lg:grid-cols-[minmax(15rem,1fr)_minmax(0,2.35fr)] xl:gap-4">
      <section className={cn("flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm", selected && "hidden lg:flex")} aria-labelledby="inbox-heading">
        <div className="space-y-3 border-b px-3 py-3.5 sm:px-4">
          <div className="flex items-center justify-between gap-1">
            <h2 id="inbox-heading" className="text-lg font-semibold tracking-tight">Chats</h2>
            <div className="flex items-center gap-1">
              {notices.length > 0 && <DropdownMenu>
                <DropdownMenuTrigger asChild><Button type="button" size="icon" variant="ghost" className="relative rounded-full" aria-label="Message notices"><Bell className="size-4" aria-hidden /><span className="absolute right-2 top-2 size-2 rounded-full bg-primary" aria-hidden /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-72 w-60 overflow-auto">
                  {notices.map((notice) => <DropdownMenuItem key={notice.revision} onSelect={() => void openById(notice.conversationId)} className="flex flex-col items-start">
                    <span>{notice.kind === "MEMBERSHIP" ? "Group membership update" : "New message"}</span>
                    <time dateTime={notice.createdAt} className="text-xs text-muted-foreground">{new Date(notice.createdAt).toLocaleString()}</time>
                  </DropdownMenuItem>)}
                </DropdownMenuContent>
              </DropdownMenu>}
              <Button ref={addButton} type="button" size="icon" variant="ghost" className="rounded-full text-primary" aria-label="New chat" title="New chat" onClick={() => beginDialog("people")}>
                <CirclePlus className="size-5" aria-hidden />
              </Button>
            </div>
          </div>
          <label className="flex items-center gap-2 rounded-xl border bg-muted/40 px-3 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="sr-only">Search conversations</span>
            <input type="search" value={name} maxLength={80} placeholder="Search chats" className="min-h-10 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              onChange={(event) => { setName(event.target.value); setOlder(null); }} />
          </label>
          <div className="flex flex-wrap gap-1" aria-label="Conversation filter" role="group">
            {filters.map((value) => <button type="button" key={value} aria-pressed={filter === value} onClick={() => changeFilter(value)}
              className={cn("min-h-8 rounded-full px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring", filter === value && "bg-primary/12 font-semibold text-primary")}>{value}</button>)}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2.5">
          {error && <p role="status" className="p-3 text-sm text-muted-foreground">{error}</p>}
          {!first && !error && <LoadingStatus label="Loading chats" className="px-3"><SkeletonRows avatar /></LoadingStatus>}
          {first && conversations.length === 0 && <div className="px-3 py-7 text-center text-sm text-muted-foreground">
            <p>{term ? "No chats match your search." : filter === "Unread" ? "You’re all caught up." : filter === "Groups" ? "No group chats yet." : filter === "Archived" ? "No archived chats." : "No chats yet."}</p>
            {filter === "All" && <Button type="button" size="sm" variant="link" className="mt-1" onClick={() => beginDialog("people")}>Find people</Button>}
          </div>}
          <ul className="space-y-1" aria-label="Conversations">
            {conversations.map((conversation) => (
              <li key={conversation.id}>
                <ChatRow conversation={conversation} current={selected?.id === conversation.id} online={onlinePeers && conversation.peer?.isAvailable ? onlinePeers.has(conversation.peer.id) : undefined}
                  onSelect={(source) => select(conversation, source)} />
              </li>
            ))}
          </ul>
          {cursor && <Button type="button" className="mt-2 w-full" variant="ghost" size="sm" disabled={loadingOlder} onClick={() => void loadOlder()}>Load more chats</Button>}
          {olderError && <p role="alert" className="px-3 text-sm text-destructive-foreground">{olderError}</p>}
          {actionError && !selected && <p role="alert" className="px-3 text-sm text-destructive-foreground">{actionError}</p>}
        </div>
      </section>

      {selected ? (
        <MessageThread key={selected.id} conversation={selected} viewerId={viewerId} handleError={handleError}
          {...media}
          online={selectedOnline} resumeAt={entryResume} remember={remember}
          draft={drafts[selected.id]} updateDraft={updateDraft} preferences={selectedConversation?.preferences}
          savePreference={savePreference} savingPreferences={savingPreferences} actionError={actionError}
          onBack={() => { focusInbox.current = true; setSelected(null); }} />
      ) : <div className="hidden min-w-0 place-content-center rounded-2xl border bg-card/70 p-6 text-center shadow-sm lg:grid">
        <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-primary/10 text-primary"><MessageCircle size={29} aria-hidden /></span>
        <h2 className="mt-4 text-xl font-semibold tracking-tight">Open a chat</h2>
        <p className="mt-1 text-sm text-muted-foreground">Pick a conversation or start a new one.</p>
      </div>}

      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open && !starting) beginDialog(null); }}>
        <DialogContent className="max-w-md rounded-2xl" onCloseAutoFocus={(event) => {
          event.preventDefault();
          const destination = openedChat.current ? threadArea.current?.querySelector<HTMLElement>("#conversation-heading") : addButton.current;
          requestAnimationFrame(() => destination?.focus({ preventScroll: true }));
          openedChat.current = false;
        }}>
          <DialogHeader>
            <DialogTitle>{dialog === "group" ? "New group" : "New chat"}</DialogTitle>
            <DialogDescription>{dialog === "group" ? "Choose members, then name the group." : "Find someone to message."}</DialogDescription>
          </DialogHeader>
          {dialog === "group" ? <CreateGroupForm viewerRole={viewerRole} viewerId={viewerId} handleError={handleError} onCreate={finishStart} onBack={() => beginDialog("people")} onSubmitting={setStarting} />
            : dialog === "people" && <div className="space-y-3">
              {canCreateChatGroup(viewerRole) && <button type="button" disabled={starting} onClick={() => beginDialog("group")} className="flex min-h-12 w-full items-center gap-3 rounded-xl bg-primary/8 px-3 text-left text-sm font-semibold text-primary hover:bg-primary/12 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
                <UsersRound className="size-5 shrink-0" aria-hidden /><span className="flex-1">New group</span><ChevronRight className="size-4 shrink-0" aria-hidden />
              </button>}
              <PeoplePicker endpoint="/recipients" viewerId={viewerId} handleError={handleError} onPick={(person) => void start(person)} disabled={starting} />
              {startError && <p role="alert" className="text-sm text-destructive-foreground">{startError}</p>}
            </div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ChatRow({ conversation, current, online, onSelect }: {
  conversation: Conversation; current: boolean; online?: boolean; onSelect: (source: HTMLButtonElement) => void;
}) {
  const name = conversationName(conversation);
  const unread = conversation.unreadCount > 0 || conversation.preferences?.manualUnread;
  const preview = conversation.preview;
  return (
    <button type="button" aria-pressed={current}
      className={cn("group relative flex min-h-[4.25rem] w-full min-w-0 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-ring", current && "bg-primary/9 ring-1 ring-inset ring-primary/15")}
      onClick={(event) => onSelect(event.currentTarget)}>
      <ChatAvatar name={name} group={Boolean(conversation.group)} photo={conversation.group?.imageId ? fileUrl(conversation.id, conversation.group.imageId) : undefined} online={online} className="size-10 sm:size-11" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-1.5">
          <span className={cn("min-w-0 flex-1 truncate text-sm font-semibold", unread && "font-bold")}>{name}</span>
          <time dateTime={conversation.updatedAt} className={cn("shrink-0 whitespace-nowrap text-[11px] text-muted-foreground", unread && "font-semibold text-primary")}>{timeLabel(conversation.updatedAt)}</time>
        </span>
        <span className="mt-0.5 flex min-h-5 items-center gap-1.5">
          <span className={cn("min-w-0 flex-1 truncate text-xs text-muted-foreground", unread && "font-medium text-foreground/85")}>{preview ? preview.text || "Attachment" : "No messages yet"}</span>
          {conversation.preferences?.pinned && <Pin aria-label="Pinned" className="size-3 shrink-0 text-muted-foreground" />}
          {conversation.preferences?.muted && <VolumeX aria-label="Muted" className="size-3 shrink-0 text-muted-foreground" />}
          {unread && <span className="grid min-h-5 min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {conversation.unreadCount || <span aria-hidden>•</span>}<span className="sr-only">{conversation.unreadCount ? " unread" : "Unread"}</span>
          </span>}
        </span>
      </span>
    </button>
  );
}

export type MessageDraft = {
  body: string; clientSendId?: string; status?: "sending" | "failed"; error?: string;
  replyTo?: { sequence: number; excerpt: string }; announcement?: boolean; attachments?: MessageAttachment[];
};
