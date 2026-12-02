"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ACCOUNT_PREFERENCES_EVENT, readAppearanceMarker } from "@/lib/account/appearance";
import { ACCOUNT_SESSION_STORAGE } from "@/lib/account/client";
import { messageFetch, MessageRequestError, MESSAGES_REFRESH_EVENT, useMessagePolling, useMessagingChanges } from "@/lib/messages/client";
import { conversationName, MESSAGE_PAGE_PATH, MESSAGE_SEARCH_MIN, type ConversationPreferences, type ConversationSummary, type InboxPage, type MessageAttachment, type MessageNotice, type MessagePage, type MessageRecipient } from "@/lib/messages/contract";
import { cn } from "@/lib/utils";
import type { AppUserRole } from "@/types/auth";
import { MessageThread } from "./message-thread";
import { groupLabels, NewGroup } from "./group-controls";

const roleNames: Record<AppUserRole, string> = {
  STUDENT: "Student",
  SUPERVISOR: "Supervisor",
  EXAMINER: "Examiner",
  ADMINISTRATOR: "Administrator",
  HOD: "Head of Department",
};
const inboxDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

type ErrorHandler = (error: unknown, fallback: string) => string;
type MediaOptions = { filesEnabled: boolean; voiceEnabled: boolean };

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
    <div className="mx-auto max-w-6xl py-6 pl-4 pr-11 sm:px-6 sm:py-8">
      <h1 className="mb-5 text-2xl font-semibold tracking-tight sm:text-3xl">Messages</h1>
      {sessionEnded ? <p role="status">Your session has changed. <a className="underline" href={`/login?next=${encodeURIComponent(MESSAGE_PAGE_PATH)}`}>Sign in to open Messages.</a></p>
        : <Inbox viewerId={viewerId} viewerRole={viewerRole} handleError={handleError} endSession={endSession} initialConversation={initialConversation} {...media} />}
    </div>
  );
}

function Inbox({ viewerId, viewerRole, handleError, endSession, initialConversation, ...media }: MediaOptions & {
  viewerId: string; viewerRole: AppUserRole; handleError: ErrorHandler; endSession: () => void; initialConversation?: string;
}) {
  const [inbox, setInbox] = useState<InboxPage | null>(null);
  const [older, setOlder] = useState<InboxPage | null>(null);
  const [error, setError] = useState("");
  const [olderError, setOlderError] = useState("");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [selected, setSelected] = useState<ConversationSummary | null>(null);
  const [drafts, setDrafts] = useState<Record<string, MessageDraft>>({});
  const [archive, setArchive] = useState(false);
  const [name, setName] = useState("");
  const [searchName, setSearchName] = useState("");
  const [notices, setNotices] = useState<MessageNotice[]>([]);
  const [actionError, setActionError] = useState("");
  const [savingPreferences, setSavingPreferences] = useState(false);
  const lastSource = useRef<HTMLButtonElement | null>(null);
  const focusInbox = useRef(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const query = new URLSearchParams({ archived: String(archive) });
  if (searchName) query.set("name", searchName);
  const filter = query.toString();
  const activeFilter = useRef(filter);
  useLayoutEffect(() => { activeFilter.current = filter; }, [filter]);
  useMessagingChanges(viewerId, endSession);

  const refresh = useCallback(async (signal: AbortSignal) => {
    try {
      const [page, noticePage] = await Promise.all([
        messageFetch<InboxPage>(`?${filter}`, viewerId, { signal }),
        messageFetch<{ notices: MessageNotice[] }>("/notices", viewerId, { signal }),
      ]);
      if (signal.aborted || activeFilter.current !== filter) return;
      setInbox(page);
      setNotices(noticePage.notices);
      setError("");
    } catch (caught) {
      if (!signal.aborted) setError(handleError(caught, "Inbox disconnected. Reconnecting…"));
      throw caught;
    }
  }, [viewerId, handleError, filter]);
  useMessagePolling(refresh, 20_000);

  const openById = useCallback(async (id: string, signal?: AbortSignal) => {
    try {
      const thread = await messageFetch<MessagePage>(`/${id}`, viewerId, { signal });
      if (!signal?.aborted) {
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
    else searchInput.current?.focus();
  }, [selected]);

  const cursor = older ? older.older : inbox?.older;
  const latest = inbox?.conversations ?? [];
  const conversations = [...latest, ...(older?.conversations ?? []).filter((entry) => !latest.some(({ id }) => id === entry.id))];
  const selectedConversation = conversations.find((entry) => entry.id === selected?.id);

  async function loadOlder() {
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError("");
    try {
      const page = await messageFetch<InboxPage>(`?${filter}&before=${encodeURIComponent(cursor)}`, viewerId);
      if (activeFilter.current !== filter) return;
      setOlder((current) => ({ conversations: [...new Map([...(current?.conversations ?? []), ...page.conversations].map((item) => [item.id, item])).values()], older: page.older }));
    } catch (caught) {
      setOlderError(handleError(caught, "Could not load older conversations."));
    } finally {
      setLoadingOlder(false);
    }
  }

  function select(conversation: ConversationSummary, source: HTMLButtonElement) {
    lastSource.current = source;
    setSelected(conversation);
  }

  function changeFilter(nextArchive: boolean, nextName: string) {
    setArchive(nextArchive);
    setSearchName(nextName);
    setInbox(null);
    setOlder(null);
  }

  async function savePreference(change: Partial<ConversationPreferences>) {
    if (!selected || savingPreferences) return;
    setSavingPreferences(true);
    setActionError("");
    try {
      await messageFetch(`/${selected.id}/preferences`, viewerId, { method: "PATCH", body: JSON.stringify(change) });
      setOlder(null);
      if (change.archived !== undefined || change.manualUnread) setSelected(null);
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

  return (
    <div className="grid items-start gap-4 [overflow-wrap:anywhere] lg:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)]">
      <section className={cn("min-w-0 rounded-xl border bg-card p-4 text-card-foreground", selected && "hidden lg:block")} aria-labelledby="inbox-heading">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="inbox-heading" className="text-lg font-semibold">Inbox</h2>
          <NewGroup viewerRole={viewerRole} viewerId={viewerId} handleError={handleError} onCreate={setSelected} />
        </div>
        <RecipientSearch viewerId={viewerId} handleError={handleError} onSelect={select} inputRef={searchInput} />
        <form className="mt-3" onSubmit={(event) => { event.preventDefault(); if (name.trim() !== searchName) changeFilter(archive, name.trim()); }}>
          <label htmlFor="conversation-search" className="text-sm font-medium">Search conversations</label>
          <div className="mt-1 flex gap-2">
            <Input id="conversation-search" type="search" value={name} maxLength={80}
              onChange={(event) => { setName(event.target.value); if (!event.target.value && searchName) changeFilter(archive, ""); }} />
            <Button type="submit" size="icon" variant="outline" aria-label="Search conversations" disabled={name.trim().length < MESSAGE_SEARCH_MIN}><Search aria-hidden="true" /></Button>
          </div>
        </form>
        <div className="mt-3 flex flex-wrap gap-1" aria-label="Conversation filter" role="group">
          <Button type="button" size="sm" variant={archive ? "ghost" : "secondary"} aria-pressed={!archive} onClick={() => { if (archive) changeFilter(false, searchName); }}>Active</Button>
          <Button type="button" size="sm" variant={archive ? "secondary" : "ghost"} aria-pressed={archive} onClick={() => { if (!archive) changeFilter(true, searchName); }}>Archived</Button>
        </div>
        {notices.length > 0 && <details className="mt-3 rounded-md border p-2 text-sm">
          <summary className="cursor-pointer font-medium">Message notices ({notices.length})</summary>
          <ul className="mt-2 max-h-48 space-y-1 overflow-auto">
            {notices.map((notice) => <li key={notice.revision}>
              <Button type="button" variant="ghost" size="sm" className="h-auto flex-wrap justify-start whitespace-normal"
                onClick={() => void openById(notice.conversationId)}>
                {notice.kind === "MEMBERSHIP" ? "Group membership update" : "New message"}
                <time dateTime={notice.createdAt} className="text-xs text-muted-foreground">{new Date(notice.createdAt).toLocaleString()}</time>
              </Button>
            </li>)}
          </ul>
        </details>}
        {error && <p role="status" className="mt-3 text-sm text-muted-foreground">{error}</p>}
        {!inbox && !error && <p role="status" className="mt-3 text-sm text-muted-foreground">Loading conversations…</p>}
        {inbox && conversations.length === 0 && <p className="mt-4 text-sm text-muted-foreground">No conversations yet.</p>}
        <ul className="mt-4 space-y-1" aria-label="Conversations">
          {conversations.map((conversation) => (
            <li key={conversation.id}>
              <button type="button" aria-pressed={selected?.id === conversation.id}
                className={cn("flex w-full min-w-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", selected?.id === conversation.id && "bg-muted")}
                onClick={(event) => select(conversation, event.currentTarget)}>
                <span className="min-w-0">
                  <span className="block break-words font-medium">{conversationName(conversation)}</span>
                  <span className="block text-sm text-muted-foreground">
                    {conversation.peer ? roleNames[conversation.peer.role] : groupLabels[conversation.group.scope]}
                    {conversation.preferences?.pinned ? " · Pinned" : ""}{conversation.preferences?.muted ? " · Muted" : ""}
                  </span>
                  {conversation.preview && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{conversation.preview.text || "Attachment"}</span>}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <time dateTime={conversation.updatedAt} className="text-xs text-muted-foreground">{inboxDate.format(new Date(conversation.updatedAt))}</time>
                  {(conversation.unreadCount > 0 || conversation.preferences?.manualUnread) &&
                    <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                      {conversation.unreadCount || "Unread"}{conversation.unreadCount > 0 && <span className="sr-only"> unread</span>}
                    </span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {cursor && <Button className="mt-3" variant="outline" size="sm" disabled={loadingOlder} onClick={() => void loadOlder()}>Load older conversations</Button>}
        {olderError && <p role="alert" className="mt-2 text-sm text-destructive">{olderError}</p>}
        {actionError && <p role="alert" className="mt-2 text-sm text-destructive">{actionError}</p>}
      </section>
      {selected ? (
        <MessageThread key={selected.id} conversation={selected} viewerId={viewerId} handleError={handleError}
          {...media}
          draft={drafts[selected.id]} updateDraft={updateDraft} preferences={selectedConversation?.preferences}
          savePreference={savePreference} savingPreferences={savingPreferences} actionError={actionError}
          onBack={() => { focusInbox.current = true; setSelected(null); }} />
      ) : <p className="hidden rounded-xl border bg-card p-6 text-sm text-muted-foreground lg:block">Choose a conversation or find someone to message.</p>}
    </div>
  );
}

export type MessageDraft = {
  body: string; clientSendId?: string; status?: "sending" | "failed"; error?: string;
  replyTo?: { sequence: number; excerpt: string }; announcement?: boolean; attachments?: MessageAttachment[];
};

function RecipientSearch({ viewerId, handleError, onSelect, inputRef }: {
  viewerId: string;
  handleError: ErrorHandler;
  onSelect: (conversation: ConversationSummary, source: HTMLButtonElement) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const [name, setName] = useState("");
  const [recipients, setRecipients] = useState<MessageRecipient[] | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || name.trim().length < MESSAGE_SEARCH_MIN) return;
    setPending(true);
    setError("");
    setRecipients(null);
    try {
      const query = new URLSearchParams({ name: name.trim() });
      const result = await messageFetch<{ recipients: MessageRecipient[] }>(`/recipients?${query}`, viewerId);
      setRecipients(result.recipients);
    } catch (caught) {
      setError(handleError(caught, "Could not search for recipients."));
    } finally {
      setPending(false);
    }
  }

  async function start(event: MouseEvent<HTMLButtonElement>, recipientId: string) {
    if (pending) return;
    const source = event.currentTarget;
    setPending(true);
    setError("");
    try {
      const conversation = await messageFetch<ConversationSummary>("", viewerId, { method: "POST", body: JSON.stringify({ recipientId }) });
      onSelect(conversation, source);
    } catch (caught) {
      setError(handleError(caught, "Could not open the conversation."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <form onSubmit={(event) => void search(event)}>
        <label htmlFor="message-recipient-search" className="text-sm font-medium">Find a recipient</label>
        <div className="mt-1 flex gap-2">
          <Input ref={inputRef} id="message-recipient-search" type="search" value={name} className="min-w-0" autoComplete="off"
            placeholder="Start of display name" aria-describedby="message-search-hint" maxLength={80} readOnly={pending}
            onChange={(event) => { setName(event.target.value); setRecipients(null); setError(""); }} />
          <Button type="submit" variant="outline" size="icon" aria-label="Search recipients" disabled={pending || name.trim().length < MESSAGE_SEARCH_MIN}><Search aria-hidden="true" /></Button>
        </div>
        <p id="message-search-hint" className="mt-1 text-xs text-muted-foreground">Enter at least {MESSAGE_SEARCH_MIN} characters.</p>
      </form>
      {pending && <p role="status" className="mt-2 text-sm text-muted-foreground">Working…</p>}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      {recipients?.length === 0 && <p role="status" className="mt-2 text-sm text-muted-foreground">No active recipients found.</p>}
      {recipients && recipients.length > 0 && (
        <ul className="mt-2 divide-y rounded-lg border" aria-label="Recipient results">
          {recipients.map((recipient) => (
            <li key={recipient.id}>
              <button type="button" disabled={pending} onClick={(event) => void start(event, recipient.id)}
                className="block w-full break-words rounded-md px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <span className="block font-medium">{recipient.displayName}</span>
                <span className="block text-muted-foreground">{roleNames[recipient.role]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
