"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { messageFetch, MessageRequestError, MESSAGES_CHANGE_EVENT, MESSAGES_REFRESH_EVENT, useMessagePolling } from "@/lib/messages/client";
import { conversationName, MESSAGE_BODY_LIMIT, type ConversationPreferences, type ConversationSummary, type DirectMessage, type GroupDetails, type MessagePage, type MessagingChange } from "@/lib/messages/contract";
import { cn } from "@/lib/utils";
import { AttachmentPicker, MessageFile, useAttachmentUpload } from "./attachments";
import { groupLabels, GroupSettings } from "./group-controls";
import { MessageActions } from "./message-actions";
import { ThreadSearch } from "./thread-search";
import { VoiceNote } from "./voice-note";
import type { MessageDraft } from "./messaging-workspace";

const messageTime = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const messageDay = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });

function mergeMessages(current: DirectMessage[], incoming: DirectMessage[]) {
  return [...new Map([...current, ...incoming].map((message) => [message.sequence, message])).values()]
    .sort((left, right) => left.sequence - right.sequence);
}

export function MessageThread({ conversation, viewerId, draft, updateDraft, handleError, onBack, preferences: inboxPreferences, savePreference, savingPreferences, actionError,
  filesEnabled, voiceEnabled }: {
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
}) {
  const { id } = conversation;
  const endpoint = "/" + id;
  const [identity, setIdentity] = useState(conversation);
  const { peer, group } = identity;
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [older, setOlder] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [failure, setFailure] = useState("");
  const [status, setStatus] = useState("Loading messages…");
  const [delivered, setDelivered] = useState(false);
  const [showLatest, setShowLatest] = useState(false);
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
  const preserveScrollHeight = useRef<number | null>(null);
  const backlog = useRef(false);
  const anchored = useRef(false);
  const scrollTarget = useRef<number | null>(null);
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
    heading.current?.focus();
    return () => { live.current = false; clearTimeout(readTimer.current); };
  }, []);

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
        changes.current.clear();
        setMessages([]);
        setRoster([]);
        setShowLatest(false);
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
      if (!scrollerElement || document.hidden || !document.hasFocus() || reading.current || anchored.current || backlog.current) return;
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
        row.focus({ preventScroll: true });
      }
    } else if (preserveScrollHeight.current !== null) {
      element.scrollTop += element.scrollHeight - preserveScrollHeight.current;
      preserveScrollHeight.current = null;
    } else if (nearBottom.current && !anchored.current) {
      element.scrollTop = element.scrollHeight;
    }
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
        setIdentity(page.group ? { id, group: page.group } : { id, peer: page.peer });
        readThrough.current = Math.max(readThrough.current, page.readSequence ?? 0);
        noticeFrom.current = page.firstNoticeSequence ?? null;
        setPeerRead(page.peerReadSequence ?? 0);
        setThreadPreferences(page.preferences);
        setUnreadStart((current) => page.firstUnreadSequence ?? current);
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
  }, [applyMessage, endpoint, viewerId, checkRead, handleError, id, unavailable]);
  useMessagePolling(refresh, 20_000);

  function onScroll() {
    const element = scroller.current;
    if (!element) return;
    nearBottom.current = element.scrollHeight - element.clientHeight - element.scrollTop < 30;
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
      nearBottom.current = true;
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
      const window = await messageFetch<{ messages: DirectMessage[]; older: number | null }>(`${endpoint}/search?sequence=${sequence}`, viewerId);
      if (revision !== generation.current) return;
      anchored.current = true;
      scrollTarget.current = sequence;
      setOlder(window.older);
      setMessages(window.messages);
      setShowLatest(true);
    } catch (error) {
      setFailure(handleError(error, "Could not open that message."));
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

  return (
    <section aria-labelledby="conversation-heading" className="min-w-0 rounded-xl border bg-card text-card-foreground">
      <header className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-2 border-b p-3 sm:flex sm:items-center sm:p-4">
        <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label="Back to inbox" className="shrink-0 lg:hidden"><ArrowLeft aria-hidden="true" /></Button>
        <div className="min-w-0 flex-1">
          <h2 ref={heading} tabIndex={-1} id="conversation-heading" className="break-words text-lg font-semibold outline-none">{unavailable ? "Messages" : conversationName(identity)}</h2>
          {!unavailable && group && <p className="text-xs text-muted-foreground">{groupLabels[group.scope]}</p>}
        </div>
        {!unavailable && group && <div className="col-start-2 sm:contents">
          <GroupSettings group={group} id={id} viewerId={viewerId} handleError={handleError} onLeave={onBack} filesEnabled={filesEnabled} />
        </div>}
      </header>
      {!unavailable && <>
        <details className="mx-4 mt-3 rounded-md border p-2">
          <summary className="cursor-pointer text-sm font-medium">Conversation settings</summary>
          <div className="mt-2 flex flex-wrap gap-1">
            <Button type="button" size="sm" variant="ghost" disabled={savingPreferences} onClick={() => void savePreference({ pinned: !preferences?.pinned })}>{preferences?.pinned ? "Unpin" : "Pin"}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={savingPreferences} onClick={() => void savePreference({ muted: !preferences?.muted })}>{preferences?.muted ? "Unmute" : "Mute"}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={savingPreferences} onClick={() => void savePreference({ archived: !preferences?.archived })}>{preferences?.archived ? "Restore" : "Archive"}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={savingPreferences} onClick={() => void savePreference({ manualUnread: true })}>Mark unread</Button>
          </div>
          {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
        </details>
        <div onFocusCapture={() => void loadRoster()}>
          <ThreadSearch id={id} viewerId={viewerId} participants={peer ? [peer] : roster} handleError={handleError} onJump={jump} />
        </div>
      </>}
      <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
        {older !== null && !unavailable && <Button type="button" size="sm" variant="outline" onClick={() => void loadOlder()} disabled={loadingOlder}>Load older messages</Button>}
        {showLatest && !unavailable && <Button type="button" size="sm" variant="ghost" onClick={jumpToLatest}>Jump to latest</Button>}
        {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
        {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
      </div>
      <div ref={scroller} role="region" aria-label="Message history" tabIndex={0} onScroll={onScroll}
        className="min-h-48 max-h-[55dvh] overflow-y-auto px-4 py-3 [overflow-anchor:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        {messages.length === 0 && !status && <p className="text-sm text-muted-foreground">No messages yet.</p>}
        <ol className="space-y-3">
          {messages.map((message, index) => {
            const mine = message.senderId === viewerId;
            const day = messageDay.format(new Date(message.createdAt));
            const previousDay = index ? messageDay.format(new Date(messages[index - 1].createdAt)) : "";
            const showUnread = unreadStart !== null && message.sequence >= unreadStart && (!index || messages[index - 1].sequence < unreadStart);
            return (
              <Fragment key={message.sequence}>
                {day !== previousDay && <li className="text-center text-xs font-medium text-muted-foreground">{day}</li>}
                {showUnread && <li className="border-y py-1 text-center text-xs font-medium text-primary">Unread messages</li>}
                <li data-message-sequence={message.sequence} tabIndex={-1}
                  className={cn("w-fit max-w-[96%] rounded-xl bg-muted px-3 py-2 outline-offset-2 focus:outline focus:outline-2 focus:outline-ring sm:max-w-[85%]", mine && "ml-auto bg-primary/10", message.kind === "SYSTEM" && "mx-auto text-center")}>
                  <div className="mb-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span className="break-words font-medium">{mine ? "You" : message.senderName ?? peer?.displayName}</span>
                    <time dateTime={message.createdAt}>{messageTime.format(new Date(message.createdAt))}</time>
                    {message.editedAt && !message.withdrawnAt && <span>Edited</span>}
                    {mine && peer && !message.withdrawnAt && message.sequence <= peerRead && <span>Read</span>}
                    <MessageActions id={id} message={message} viewerId={viewerId} direct={Boolean(peer)} handleError={handleError}
                      onChange={(replacement) => applyMessage(message.sequence, replacement)}
                      onReply={() => {
                        if (!draft?.status) {
                          changeDraft({ replyTo: { sequence: message.sequence, excerpt: (message.body || message.attachments?.[0]?.name || "Message").slice(0, 160) } });
                          requestAnimationFrame(() => composer.current?.focus());
                        }
                      }} />
                  </div>
                  {!message.withdrawnAt && message.kind === "ANNOUNCEMENT" && <p className="text-xs font-semibold text-primary">Announcement</p>}
                  {!message.withdrawnAt && message.kind === "FORWARDED" && <p className="text-xs text-muted-foreground">Forwarded</p>}
                  {!message.withdrawnAt && message.reply && (
                    message.reply.senderName ? <button type="button" className="mb-1 block border-l-2 px-2 text-left text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => void jump(message.reply!.sequence)}>{message.reply.senderName} · {message.reply.excerpt || "Open original"}</button>
                      : <p className="mb-1 border-l-2 px-2 text-xs text-muted-foreground">Original message unavailable</p>
                  )}
                  <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{message.withdrawnAt ? "Message unsent" : message.body}</p>
                  {message.attachments?.map((file) => <MessageFile key={file.id} id={id} file={file} />)}
                  {Boolean(message.reactions?.length) && <ul className="mt-1 flex flex-wrap gap-1" aria-label="Reactions">
                    {message.reactions!.map(({ emoji, count, mine }) => <li key={emoji} className={cn("rounded-full border px-1.5 text-xs", mine && "border-primary")} title={mine ? "Includes your reaction" : undefined}>{emoji} {count}</li>)}
                  </ul>}
                </li>
              </Fragment>
            );
          })}
        </ol>
      </div>
      {!unavailable && (
        <form className="border-t p-4" onSubmit={(event) => { if (upload.progress) event.preventDefault(); else void submit(event); }}
          onDragOver={(event) => { if (filesEnabled && event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
          onDrop={(event) => {
            if (!filesEnabled || !event.dataTransfer.files.length) return;
            event.preventDefault();
            void upload.upload(Array.from(event.dataTransfer.files));
          }}>
          <label htmlFor="direct-message" className="text-sm font-medium">Message</label>
          {peer?.isAvailable === false && <p className="mt-1 text-sm text-muted-foreground">This account is unavailable for new messages.</p>}
          {draft?.replyTo && <div className="my-1 flex flex-wrap items-center gap-2 rounded border p-2 text-xs">
            <span>Replying to {draft.replyTo.excerpt}</span>
            <Button type="button" variant="ghost" size="sm" disabled={Boolean(draft.status)} onClick={() => changeDraft({ replyTo: undefined })}>Remove reply</Button>
          </div>}
          <Textarea id="direct-message" ref={composer} value={draft?.body ?? ""} maxLength={MESSAGE_BODY_LIMIT} rows={3}
            readOnly={Boolean(draft?.status) || peer?.isAvailable === false} className="mt-1 resize-y"
            onChange={(event) => changeDraft({ body: event.target.value })}
            onPaste={(event) => {
              const images = Array.from(event.clipboardData.files).filter(({ type }) => ["image/jpeg", "image/png"].includes(type));
              if (filesEnabled && images.length) { event.preventDefault(); void upload.upload(images); }
            }} />
          {filesEnabled && <AttachmentPicker files={files} disabled={composerDisabled} upload={upload}
            onRemove={(file) => changeDraft({ attachments: draftRef.current?.attachments?.filter(({ id: fileId }) => fileId !== file.id) })} />}
          {voiceEnabled && <VoiceNote disabled={composerDisabled || Boolean(upload.progress)} attach={(file) => upload.upload([file])} />}
          {group?.ownerUserId === viewerId && group.canManage && <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft?.announcement ?? false} disabled={Boolean(draft?.status)} onChange={(event) => changeDraft({ announcement: event.target.checked })} />
            Send as announcement
          </label>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={Boolean(upload.progress) || (!draft?.body.trim() && !draft?.attachments?.length) || draft?.status === "sending" || (peer?.isAvailable === false && draft?.status !== "failed")}>
              {draft?.status === "sending" ? "Sending…" : draft?.status === "failed" ? "Retry send" : "Send"}
            </Button>
            {draft?.status === "failed" && <Button type="button" variant="outline" onClick={() => {
              for (const file of files) void upload.remove(file, () => undefined);
              updateDraft(id, null);
              composer.current?.focus();
            }}>Discard draft</Button>}
            {delivered && <span role="status" className="text-sm text-muted-foreground">Sent</span>}
          </div>
          {draft?.error && <p role="alert" className="mt-2 text-sm text-destructive">{draft.error}</p>}
        </form>
      )}
    </section>
  );
}
