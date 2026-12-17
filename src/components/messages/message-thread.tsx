"use client";

import { LoadingStatus } from "@/components/dashboard/dashboard-skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowLeft, Check, CheckCheck, Ellipsis, MessageCircle, Search, Send, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { messageFetch, MessageRequestError, MESSAGES_CHANGE_EVENT, MESSAGES_REFRESH_EVENT, useMessagePolling } from "@/lib/messages/client";
import { conversationName, MESSAGE_BODY_LIMIT, type ConversationPreferences, type ConversationSummary, type DirectMessage, type GroupDetails, type MessagePage, type MessagingChange } from "@/lib/messages/contract";
import { cn } from "@/lib/utils";
import { AttachmentButton, AttachmentQueue, fileUrl, MessageFile, useAttachmentUpload } from "./attachments";
import { ChatAvatar, chatRoleNames } from "./chat-avatar";
import { groupLabels, GroupSettings } from "./group-controls";
import { MessageActions } from "./message-actions";
import { ThreadSearch } from "./thread-search";
import { VoiceNote } from "./voice-note";
import type { MessageDraft } from "./messaging-workspace";

const messageTime = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const messageDay = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });
const tailThreshold = 30;

function mergeMessages(current: DirectMessage[], incoming: DirectMessage[]) {
  return [...new Map([...current, ...incoming].map((message) => [message.sequence, message])).values()]
    .sort((left, right) => left.sequence - right.sequence);
}

export function MessageThread({ conversation, viewerId, draft, updateDraft, handleError, onBack, preferences: inboxPreferences, savePreference, savingPreferences, actionError,
  filesEnabled, voiceEnabled, online, resumeAt, remember }: {
  conversation: ConversationSummary;
  viewerId: string;
  draft: MessageDraft | undefined;
  updateDraft: (id: string, draft: MessageDraft | null) => void;
  handleError: (error: unknown, fallback: string) => string;
  onBack: () => void;
  preferences?: ConversationPreferences;
  savePreference: (change: Partial<ConversationPreferences>) => Promise<void>;
  savingPreferences: boolean;
  actionError: string;
  filesEnabled: boolean;
  voiceEnabled: boolean;
  online?: boolean;
  resumeAt?: number;
  remember: (id: string, sequence: number | null) => void;
}) {
  const { id } = conversation;
  const endpoint = "/" + id;
  const [identity, setIdentity] = useState(conversation);
  const { peer, group } = identity;
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [older, setOlder] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [failure, setFailure] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [delivered, setDelivered] = useState(false);
  const [showLatest, setShowLatest] = useState(false);
  const [moreInWindow, setMoreInWindow] = useState(false);
  const [loadingNewer, setLoadingNewer] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [peerRead, setPeerRead] = useState(0);
  const [unreadStart, setUnreadStart] = useState<number | null>(null);
  const [roster, setRoster] = useState<GroupDetails["members"]>([]);
  const [threadPreferences, setThreadPreferences] = useState<ConversationPreferences | undefined>(undefined);
  const preferences = inboxPreferences ?? threadPreferences;
  const heading = useRef<HTMLHeadingElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const tail = useRef<number | null>(null);
  const readThrough = useRef(0);
  const noticeFrom = useRef<number | null>(null);
  const reading = useRef(false);
  const nearBottom = useRef(true);
  const lastFollowScrollTop = useRef<number | null>(null);
  const preserveScrollHeight = useRef<number | null>(null);
  const backlog = useRef(false);
  const anchored = useRef(false);
  const readAnchor = useRef(false);
  const scrollTarget = useRef<number | null>(null);
  const focusTarget = useRef(false);
  const resumePoint = useRef<number | null>(resumeAt ?? null);
  const initialPosition = useRef(true);
  const changes = useRef(new Map<number, MessagingChange["kind"]>());
  const generation = useRef(0);
  const readTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const live = useRef(true);
  const draftRef = useRef(draft);
  useLayoutEffect(() => { draftRef.current = draft; }, [draft]);
  const files = draft?.attachments ?? [];
  const composerDisabled = Boolean(draft?.status) || peer?.isAvailable === false || unavailable;
  const upload = useAttachmentUpload({
    id, viewerId, files, disabled: composerDisabled, handleError,
    append: (file) => changeDraft({ attachments: [...(draftRef.current?.attachments ?? []), file] }),
  });

  useEffect(() => {
    live.current = true;
    heading.current?.focus({ preventScroll: true });
    return () => {
      live.current = false;
      clearTimeout(readTimer.current);
      if (!initialPosition.current) remember(id, resumePoint.current);
    };
  }, [id, remember]);

  const applyMessage = useCallback((sequence: number, replacement: DirectMessage | null) => {
    setMessages((current) => current.flatMap((message) => {
      if (message.sequence === sequence) return replacement ? [replacement] : [];
      if (message.reply?.sequence !== sequence) return [message];
      return [{ ...message, reply: { sequence, senderName: replacement?.withdrawnAt ? null : replacement?.senderName ?? null,
        excerpt: replacement?.withdrawnAt ? null : replacement?.body.slice(0, 160) ?? null } }];
    }));
  }, []);

  useEffect(() => {
    const collect = (event: Event) => {
      const detail = (event as CustomEvent<{ reset: boolean; changes: MessagingChange[] }>).detail;
      if (detail.reset) {
        generation.current += 1;
        tail.current = null;
        anchored.current = false;
        readAnchor.current = false;
        changes.current.clear();
        setMessages([]);
        setRoster([]);
        setShowLatest(false);
        setMoreInWindow(false);
      }
      for (const item of detail.changes) {
        if (item.conversationId !== id) continue;
        if (item.kind === "MEMBERSHIP") setRoster([]);
        if (item.sequence !== null && ["HIDDEN", "MESSAGE", "REACTION"].includes(item.kind)) changes.current.set(item.sequence, item.kind);
      }
    };
    window.addEventListener(MESSAGES_CHANGE_EVENT, collect);
    return () => window.removeEventListener(MESSAGES_CHANGE_EVENT, collect);
  }, [id]);

  const checkRead = useCallback(() => {
    clearTimeout(readTimer.current);
    readTimer.current = setTimeout(async () => {
      const scrollerElement = scroller.current;
      if (!scrollerElement || document.hidden || !document.hasFocus() || reading.current || (anchored.current && !readAnchor.current) || backlog.current) return;
      const bounds = scrollerElement.getBoundingClientRect();
      const top = Math.max(0, bounds.top);
      const bottom = Math.min(window.innerHeight, bounds.bottom);
      let sequence = 0;
      for (const row of scrollerElement.querySelectorAll<HTMLElement>("[data-message-sequence]")) {
        const rect = row.getBoundingClientRect();
        if (Math.min(bottom, rect.bottom) - Math.max(top, rect.top) >= Math.min(20, rect.height) && rect.height > 0) {
          sequence = Number(row.dataset.messageSequence);
        }
      }
      const canClearNotice = noticeFrom.current !== null && noticeFrom.current <= sequence;
      if (!sequence || (sequence <= readThrough.current && !preferences?.manualUnread && !canClearNotice)) return;
      reading.current = true;
      try {
        await messageFetch<void>(endpoint, viewerId, { method: "PATCH", body: JSON.stringify({ sequence }) });
        readThrough.current = Math.max(sequence, readThrough.current);
        if (canClearNotice) noticeFrom.current = null;
        if (live.current) window.dispatchEvent(new Event(MESSAGES_REFRESH_EVENT));
      } catch (error) {
        if (live.current) handleError(error, "Could not update unread messages.");
      } finally {
        reading.current = false;
      }
    }, 120);
  }, [endpoint, viewerId, handleError, preferences?.manualUnread]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    if (scrollTarget.current !== null) {
      const row = element.querySelector<HTMLElement>(`[data-message-sequence="${scrollTarget.current}"]`);
      scrollTarget.current = null;
      if (row) {
        element.scrollTop += row.getBoundingClientRect().top - element.getBoundingClientRect().top - 12;
        if (focusTarget.current) row.focus({ preventScroll: true });
      }
    } else if (preserveScrollHeight.current !== null) {
      element.scrollTop += element.scrollHeight - preserveScrollHeight.current;
      preserveScrollHeight.current = null;
    } else if (nearBottom.current && !anchored.current) {
      // A live update can render after the user scrolls up and before the scroll event arrives.
      if (lastFollowScrollTop.current === null || lastFollowScrollTop.current - element.scrollTop < tailThreshold) {
        element.scrollTop = element.scrollHeight;
        lastFollowScrollTop.current = element.scrollTop;
      }
    }
    focusTarget.current = false;
    checkRead();
  }, [messages, checkRead]);

  useEffect(() => {
    window.addEventListener("focus", checkRead);
    window.addEventListener("scroll", checkRead, { passive: true });
    document.addEventListener("visibilitychange", checkRead);
    return () => {
      clearTimeout(readTimer.current);
      window.removeEventListener("focus", checkRead);
      window.removeEventListener("scroll", checkRead);
      document.removeEventListener("visibilitychange", checkRead);
    };
  }, [checkRead]);

  const refresh = useCallback(async (signal: AbortSignal) => {
    if (unavailable) return;
    const revision = generation.current;
    const stale = () => signal.aborted || revision !== generation.current;
    try {
      const pending = [...changes.current.entries()].slice(0, 12);
      if (tail.current !== null) {
        for (const [sequence, kind] of pending) {
          if (sequence <= tail.current || kind === "HIDDEN" || anchored.current) {
            try {
              const message = kind === "HIDDEN" ? null : await messageFetch<DirectMessage>(`${endpoint}/message/${sequence}`, viewerId, { signal });
              if (stale()) return;
              applyMessage(sequence, message);
            } catch (error) {
              if (stale()) return;
              if (error instanceof MessageRequestError && error.status === 404) applyMessage(sequence, null);
              else throw error;
            }
          }
          if (changes.current.get(sequence) === kind) changes.current.delete(sequence);
        }
      } else {
        changes.current.clear();
      }
      for (let pageNumber = 0; pageNumber < 3; pageNumber += 1) {
        const firstLoad = tail.current === null;
        const page = await messageFetch<MessagePage>(firstLoad || anchored.current ? endpoint : `${endpoint}?after=${tail.current}`, viewerId, { signal });
        if (stale()) return;
        const target = firstLoad && initialPosition.current ? resumeAt ?? page.firstUnreadSequence : null;
        const historyWindow = target != null && page.older !== null && target < page.messages[0].sequence
          ? await messageFetch<{ messages: DirectMessage[]; older: number | null; more: boolean }>(`${endpoint}/search?sequence=${target}`, viewerId, { signal })
            .catch((error: unknown) => {
              if (error instanceof MessageRequestError && error.status === 404) return null;
              throw error;
            })
          : null;
        if (stale()) return;
        setIdentity(page.group ? { id, group: page.group } : { id, peer: page.peer });
        readThrough.current = Math.max(readThrough.current, page.readSequence ?? 0);
        noticeFrom.current = page.firstNoticeSequence ?? null;
        setPeerRead(page.peerReadSequence ?? 0);
        setThreadPreferences(page.preferences);
        setUnreadStart((current) => page.firstUnreadSequence ?? current);
        if (firstLoad && initialPosition.current) {
          initialPosition.current = false;
          if (target != null && (historyWindow || page.messages.some(({ sequence }) => sequence === target))) {
            scrollTarget.current = target;
            nearBottom.current = false;
            resumePoint.current = target;
          }
          if (historyWindow) {
            anchored.current = true;
            readAnchor.current = true;
            backlog.current = false;
            tail.current = historyWindow.messages.at(-1)?.sequence ?? 0;
            setOlder(historyWindow.older);
            setMoreInWindow(historyWindow.more);
            setShowLatest(true);
            setMessages(historyWindow.messages);
            break;
          }
        }
        if (anchored.current) break;
        if (firstLoad) setOlder(page.older);
        const latest = page.messages.at(-1);
        if (latest) {
          tail.current = latest.sequence;
          setMessages((current) => mergeMessages(current, page.messages));
        } else if (firstLoad) tail.current = 0;
        backlog.current = page.hasMoreNewer;
        if (!page.hasMoreNewer) break;
      }
      setStatus("");
      checkRead();
      if (backlog.current || changes.current.size) window.dispatchEvent(new Event(MESSAGES_REFRESH_EVENT));
    } catch (error) {
      if (stale()) return;
      if (error instanceof MessageRequestError && error.status === 404) {
        setMessages([]);
        setRoster([]);
        setUnavailable(true);
        setStatus("This conversation is unavailable.");
        return;
      }
      setStatus(handleError(error, "Messages disconnected. Reconnecting…"));
      throw error;
    }
  }, [applyMessage, endpoint, viewerId, checkRead, handleError, id, unavailable, resumeAt]);
  useMessagePolling(refresh, 20_000);

  function onScroll() {
    const element = scroller.current;
    if (!element) return;
    nearBottom.current = element.scrollHeight - element.clientHeight - element.scrollTop < tailThreshold;
    if (nearBottom.current) lastFollowScrollTop.current = element.scrollTop;
    const top = element.getBoundingClientRect().top;
    const firstVisible = Array.from(element.querySelectorAll<HTMLElement>("[data-message-sequence]"))
      .find((row) => row.getBoundingClientRect().bottom > top + 1);
    resumePoint.current = nearBottom.current && !anchored.current ? null : Number(firstVisible?.dataset.messageSequence) || null;
    setShowLatest(anchored.current || !nearBottom.current);
    checkRead();
  }

  async function loadOlder() {
    if (older === null || loadingOlder) return;
    const revision = generation.current;
    setLoadingOlder(true);
    setFailure("");
    try {
      const page = await messageFetch<MessagePage>(`${endpoint}?before=${older}`, viewerId);
      if (revision !== generation.current) return;
      preserveScrollHeight.current = scroller.current?.scrollHeight ?? null;
      setMessages((current) => mergeMessages(current, page.messages));
      setOlder(page.older);
    } catch (error) {
      setFailure(handleError(error, "Could not load older messages."));
    } finally {
      setLoadingOlder(false);
    }
  }

  function jumpToLatest() {
    if (anchored.current) {
      generation.current += 1;
      tail.current = null;
      anchored.current = false;
      readAnchor.current = false;
      resumePoint.current = null;
      nearBottom.current = true;
      lastFollowScrollTop.current = null;
      setMoreInWindow(false);
      setMessages([]);
      setShowLatest(false);
      window.dispatchEvent(new Event(MESSAGES_REFRESH_EVENT));
      return;
    }
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
    onScroll();
  }

  async function jump(sequence: number) {
    const revision = ++generation.current;
    setFailure("");
    try {
      const window = await messageFetch<{ messages: DirectMessage[]; older: number | null; more: boolean }>(`${endpoint}/search?sequence=${sequence}`, viewerId);
      if (revision !== generation.current) return;
      anchored.current = true;
      readAnchor.current = false;
      focusTarget.current = true;
      scrollTarget.current = sequence;
      tail.current = window.messages.at(-1)?.sequence ?? sequence;
      setOlder(window.older);
      setMoreInWindow(window.more);
      setMessages(window.messages);
      setShowLatest(true);
    } catch (error) {
      setFailure(handleError(error, "Could not open that message."));
    }
  }

  async function loadNewer() {
    if (!anchored.current || loadingNewer || tail.current === null) return;
    const revision = generation.current;
    setLoadingNewer(true);
    setFailure("");
    try {
      const page = await messageFetch<MessagePage>(endpoint + "?after=" + tail.current, viewerId);
      if (revision !== generation.current) return;
      tail.current = page.messages.at(-1)?.sequence ?? tail.current;
      setMoreInWindow(page.hasMoreNewer);
      setMessages((current) => mergeMessages(current, page.messages));
    } catch (error) {
      setFailure(handleError(error, "Could not load newer messages."));
    } finally {
      setLoadingNewer(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || (!draft.body.trim() && !draft.attachments?.length) || draft.status === "sending" || (peer?.isAvailable === false && draft.status !== "failed")) return;
    const sending: MessageDraft = { ...draft, body: draft.body.trim(), clientSendId: draft.clientSendId ?? crypto.randomUUID(), status: "sending", error: undefined };
    setDelivered(false);
    updateDraft(id, sending);
    try {
      const message = await messageFetch<DirectMessage>(endpoint, viewerId, {
        method: "POST", body: JSON.stringify({ clientSendId: sending.clientSendId, body: sending.body, replyToSequence: sending.replyTo?.sequence,
          announcement: sending.announcement, attachmentIds: sending.attachments?.map(({ id: fileId }) => fileId) }),
      });
      updateDraft(id, null);
      if (anchored.current) jumpToLatest();
      else {
        nearBottom.current = true;
        lastFollowScrollTop.current = null;
        setMessages((current) => mergeMessages(current, [message]));
      }
      setDelivered(true);
      composer.current?.focus();
      window.dispatchEvent(new Event(MESSAGES_REFRESH_EVENT));
    } catch (error) {
      updateDraft(id, { ...sending, status: "failed", error: handleError(error, "Delivery could not be confirmed. Retry to check or send again.") });
    }
  }

  function changeDraft(change: Partial<MessageDraft>) {
    setDelivered(false);
    const next = { body: "", ...draftRef.current, ...change };
    draftRef.current = next;
    updateDraft(id, next);
  }

  async function loadRoster() {
    if (!group || roster.length) return;
    try { setRoster((await messageFetch<GroupDetails>(`${endpoint}/group`, viewerId)).members); }
    catch (error) { setFailure(handleError(error, "Could not load the group members.")); }
  }

  const title = unavailable ? "Messages" : conversationName(identity);
  const subtitle = group ? groupLabels[group.scope] : peer?.isAvailable === false ? "Account unavailable"
    : peer ? [online === undefined ? "" : online ? "Online in Messages" : "Offline in Messages", chatRoleNames[peer.role]].filter(Boolean).join(" · ") : "";
  const sending = draft?.status === "sending";
  const ready = !upload.progress && (Boolean(draft?.body.trim()) || files.length > 0) && !sending
    && (peer?.isAvailable !== false || draft?.status === "failed");

  return (
    <section aria-labelledby="conversation-heading" className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm">
      <header className="grid shrink-0 grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-2 border-b px-2 py-2 min-[480px]:flex min-[480px]:py-3 sm:gap-3 sm:px-4">
        <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label="Back to inbox" title="Back to chats" className="size-9 shrink-0 rounded-full lg:hidden"><ArrowLeft aria-hidden /></Button>
        {!unavailable && <ChatAvatar name={title} group={Boolean(group)} photo={group?.imageId ? fileUrl(id, group.imageId) : undefined} online={group ? undefined : online} className="size-9 sm:size-11" />}
        <div className="col-end-4 min-w-0 flex-1">
          <h2 ref={heading} tabIndex={-1} id="conversation-heading" title={title} className="truncate text-base font-semibold outline-none sm:text-lg">{title}</h2>
          {!unavailable && subtitle && <p className="truncate text-xs text-muted-foreground" title={subtitle}>{subtitle}</p>}
        </div>
        {!unavailable && <div className="col-span-full flex shrink-0 justify-end gap-0.5 sm:gap-1">
          {group && <GroupSettings group={group} id={id} viewerId={viewerId} handleError={handleError} onLeave={onBack} filesEnabled={filesEnabled} />}
          <Dialog open={searchOpen} onOpenChange={(open) => { setSearchOpen(open); if (open) void loadRoster(); }}>
            <DialogTrigger asChild><Button type="button" size="icon" variant="ghost" className="size-9 rounded-full" aria-label="Search conversation" title="Search conversation"><Search aria-hidden /></Button></DialogTrigger>
            <DialogContent className="max-h-[85dvh] overflow-y-auto">
              <DialogHeader><DialogTitle>Search and shared files</DialogTitle><DialogDescription>Find messages or attachments in this chat.</DialogDescription></DialogHeader>
              <ThreadSearch id={id} viewerId={viewerId} participants={peer ? [peer] : roster} handleError={handleError} onJump={(sequence) => {
                setSearchOpen(false);
                return jump(sequence);
              }} />
            </DialogContent>
          </Dialog>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" size="icon" variant="ghost" className="size-9 rounded-full" aria-label="Conversation settings" title="Conversation settings"><Ellipsis aria-hidden /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={savingPreferences} onSelect={() => void savePreference({ pinned: !preferences?.pinned })}>{preferences?.pinned ? "Unpin" : "Pin"}</DropdownMenuItem>
              <DropdownMenuItem disabled={savingPreferences} onSelect={() => void savePreference({ muted: !preferences?.muted })}>{preferences?.muted ? "Unmute" : "Mute"}</DropdownMenuItem>
              <DropdownMenuItem disabled={savingPreferences} onSelect={() => void savePreference({ archived: !preferences?.archived })}>{preferences?.archived ? "Restore" : "Archive"}</DropdownMenuItem>
              <DropdownMenuItem disabled={savingPreferences} onSelect={() => void savePreference({ manualUnread: true })}>Mark unread</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>}
      </header>

      {(actionError || failure || status) && <div className="space-y-1 px-4 py-2">
        {(failure || actionError) && <p role="alert" className="text-sm text-destructive-foreground">{failure || actionError}</p>}
        {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
      </div>}
      <div className="relative min-h-0 flex-1 bg-muted/30">
        <div ref={scroller} role="region" aria-label="Message history" tabIndex={0} onScroll={onScroll}
          className="h-full overflow-y-auto overscroll-contain px-2.5 py-3 [overflow-anchor:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5 sm:py-4">
          {older !== null && !unavailable && <div className="mb-3 text-center"><Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => void loadOlder()} disabled={loadingOlder}>Load older messages</Button></div>}
          {status === null && messages.length === 0 && !unavailable && (
            <LoadingStatus label="Loading messages" className="space-y-4">
              <Skeleton className="h-14 w-3/5 rounded-2xl" />
              <Skeleton className="ml-auto h-10 w-2/5 rounded-2xl" />
              <Skeleton className="h-20 w-2/3 rounded-2xl" />
            </LoadingStatus>
          )}
          {messages.length === 0 && status === "" && !unavailable && <div className="grid h-full place-content-center gap-2 text-center text-sm text-muted-foreground">
            <MessageCircle className="mx-auto size-7 text-primary/65" aria-hidden /><p>No messages yet.</p>
          </div>}
          <ol className="space-y-2.5">
            {messages.map((message, index) => {
              const mine = message.senderId === viewerId;
              const previous = messages[index - 1];
              const day = messageDay.format(new Date(message.createdAt));
              const firstOfDay = !previous || day !== messageDay.format(new Date(previous.createdAt));
              const showUnread = unreadStart !== null && message.sequence >= unreadStart && (!previous || previous.sequence < unreadStart);
              const system = message.kind === "SYSTEM";
              const sender = message.senderName ?? peer?.displayName ?? "Former member";
              const showSender = !mine && (firstOfDay || showUnread || previous?.senderId !== message.senderId || previous?.kind === "SYSTEM");
              const read = message.sequence <= peerRead;
              return (
                <Fragment key={message.sequence}>
                  {firstOfDay && <li className="py-1.5 text-center"><span className="rounded-full border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground">{day}</span></li>}
                  {showUnread && <li className="flex items-center gap-3 py-1.5 text-xs font-semibold text-primary before:h-px before:flex-1 before:bg-primary/20 after:h-px after:flex-1 after:bg-primary/20">Unread messages</li>}
                  <li data-message-sequence={message.sequence} tabIndex={-1}
                    className={cn("group/message flex min-w-0 items-start gap-1.5 rounded-xl outline-offset-2 focus:outline-2 focus:outline-ring sm:gap-2",
                      mine && "flex-row-reverse", system && "justify-center")}>
                    {system ? (
                      <p className="max-w-[85%] rounded-full bg-card px-3 py-1 text-center text-xs text-muted-foreground [overflow-wrap:anywhere]">{message.body}</p>
                    ) : <>
                      {!mine && (showSender ? <ChatAvatar name={sender} className="mt-0.5 size-7 text-[0.625rem] sm:size-8" /> : <span className="w-7 shrink-0 sm:w-8" aria-hidden />)}
                      <div className="min-w-0 max-w-[min(85%,42rem)]">
                        <div className={cn("rounded-2xl border border-transparent px-3 py-2 text-sm",
                          mine ? "rounded-tr-md bg-primary text-primary-foreground" : "rounded-tl-md border-border/65 bg-card shadow-xs")}>
                          {showSender && group && <p className="mb-0.5 text-xs font-semibold text-primary [overflow-wrap:anywhere]">{sender}</p>}
                          {!message.withdrawnAt && message.kind === "ANNOUNCEMENT" && <p className="mb-0.5 text-xs font-semibold opacity-85">Announcement</p>}
                          {!message.withdrawnAt && message.kind === "FORWARDED" && <p className="mb-0.5 text-xs italic opacity-85">Forwarded</p>}
                          {!message.withdrawnAt && message.reply && (
                            message.reply.senderName ? <button type="button" className="mb-1.5 block w-full rounded-md border-l-2 border-current bg-background/12 px-2 py-1 text-left text-xs [overflow-wrap:anywhere] hover:underline"
                              onClick={() => void jump(message.reply!.sequence)}>{message.reply.senderName} · {message.reply.excerpt || "Open original"}</button>
                              : <p className="mb-1 border-l-2 px-2 text-xs opacity-75">Original message unavailable</p>
                          )}
                          {(message.withdrawnAt || message.body) && <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", message.withdrawnAt && "italic opacity-85")}>{message.withdrawnAt ? "Message unsent" : message.body}</p>}
                          {message.attachments?.map((file) => <MessageFile key={file.id} id={id} file={file} />)}
                          <div className="mt-0.5 flex flex-wrap items-center justify-end gap-x-1.5 text-[0.625rem] tabular-nums opacity-85">
                            {message.editedAt && !message.withdrawnAt && <span>Edited</span>}
                            <time dateTime={message.createdAt}>{messageTime.format(new Date(message.createdAt))}</time>
                            {mine && !message.withdrawnAt && (peer && read
                              ? <span className="inline-flex items-center" title="Read"><CheckCheck className="size-3.5" aria-hidden /><span className="sr-only">Read</span></span>
                              : <span className="inline-flex items-center" title="Sent"><Check className="size-3.5" aria-hidden /><span className="sr-only">Sent</span></span>)}
                          </div>
                        </div>
                        {Boolean(message.reactions?.length) && <ul className={cn("mt-1 flex flex-wrap gap-1 px-0.5", mine && "justify-end")} aria-label="Reactions">
                          {message.reactions!.map(({ emoji, count, mine }) => <li key={emoji} className={cn("rounded-full border bg-card px-1.5 py-0.5 text-xs tabular-nums", mine && "border-primary/50 bg-primary/10")} title={mine ? "Includes your reaction" : undefined}>{emoji} {count}</li>)}
                        </ul>}
                      </div>
                      <MessageActions id={id} message={message} viewerId={viewerId} direct={Boolean(peer)} handleError={handleError}
                        onChange={(replacement) => applyMessage(message.sequence, replacement)}
                        onReply={() => {
                          if (!draft?.status) {
                            changeDraft({ replyTo: { sequence: message.sequence, excerpt: (message.body || message.attachments?.[0]?.name || "Message").slice(0, 160) } });
                            requestAnimationFrame(() => composer.current?.focus());
                          }
                        }} />
                    </>}
                  </li>
                </Fragment>
              );
            })}
          </ol>
          {moreInWindow && !unavailable && <div className="mt-3 pb-8 text-center">
            <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => void loadNewer()} disabled={loadingNewer}>Load newer messages</Button>
          </div>}
        </div>
        {showLatest && !unavailable && <Button type="button" size="sm" variant="outline" className="absolute right-3 bottom-3 rounded-full bg-card shadow-sm" onClick={jumpToLatest}>
          <ArrowDown aria-hidden /> Jump to latest
        </Button>}
      </div>

      {!unavailable && (
        <form className="shrink-0 border-t p-2.5 sm:px-4 sm:py-3" onSubmit={(event) => { if (!ready) event.preventDefault(); else void submit(event); }}
          onDragOver={(event) => { if (filesEnabled && event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
          onDrop={(event) => {
            if (!filesEnabled || !event.dataTransfer.files.length) return;
            event.preventDefault();
            void upload.upload(Array.from(event.dataTransfer.files));
          }}>
          {peer?.isAvailable === false && <p className="mb-2 text-xs text-muted-foreground">This account is unavailable for new messages.</p>}
          {draft?.replyTo && <div className="mb-2 flex items-center gap-2 rounded-lg border-l-2 border-primary bg-muted px-2.5 py-1 text-xs">
            <span className="min-w-0 flex-1 truncate">Replying to {draft.replyTo.excerpt}</span>
            <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="Remove reply" title="Remove reply" disabled={Boolean(draft.status)}
              onClick={() => changeDraft({ replyTo: undefined })}><X aria-hidden /></Button>
          </div>}
          {filesEnabled && <AttachmentQueue files={files} disabled={composerDisabled} upload={upload}
            onRemove={(file) => changeDraft({ attachments: draftRef.current?.attachments?.filter(({ id: fileId }) => fileId !== file.id) })} />}
          <div className="flex min-w-0 items-end gap-0.5 sm:gap-1.5">
            {filesEnabled && <AttachmentButton disabled={composerDisabled} upload={upload} />}
            <label htmlFor="direct-message" className="sr-only">Message</label>
            <Textarea id="direct-message" ref={composer} value={draft?.body ?? ""} maxLength={MESSAGE_BODY_LIMIT} rows={1} placeholder="Type a message…"
              readOnly={composerDisabled} className="max-h-28 min-h-10 min-w-0 flex-1 resize-none rounded-2xl bg-muted/45 px-3"
              onChange={(event) => changeDraft({ body: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !event.currentTarget.readOnly) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              onPaste={(event) => {
                const images = Array.from(event.clipboardData.files).filter(({ type }) => ["image/jpeg", "image/png"].includes(type));
                if (filesEnabled && images.length) { event.preventDefault(); void upload.upload(images); }
              }} />
            {voiceEnabled && <VoiceNote disabled={composerDisabled || Boolean(upload.progress)} attach={(file) => {
              if (!composer.current) return;
              composer.current.focus();
              void upload.upload([file]);
            }} />}
            <Button type="submit" size={draft?.status === "failed" ? "sm" : "icon"} className="size-10 shrink-0 rounded-full data-[size=sm]:w-auto data-[size=sm]:px-3"
              aria-label={sending ? "Sending…" : draft?.status === "failed" ? "Retry send" : "Send"} title="Send" disabled={!ready}>
              {draft?.status === "failed" ? "Retry send" : <Send className="size-4" aria-hidden />}
            </Button>
          </div>
          {group?.ownerUserId === viewerId && group.canManage && <label className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <input type="checkbox" className="accent-primary" checked={draft?.announcement ?? false} disabled={Boolean(draft?.status)} onChange={(event) => changeDraft({ announcement: event.target.checked })} />
            Send as announcement
          </label>}
          {draft?.error && <p role="alert" className="mt-1 text-xs text-destructive-foreground">{draft.error}</p>}
          {draft?.status === "failed" && <Button type="button" size="sm" variant="ghost" onClick={() => {
            for (const file of files) void upload.remove(file, () => undefined);
            updateDraft(id, null);
            composer.current?.focus();
          }}>Discard draft</Button>}
          <span role="status" className="sr-only">{sending ? "Sending…" : delivered ? "Sent" : ""}</span>
        </form>
      )}
    </section>
  );
}
