"use client";

import { useState } from "react";
import { MoreHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { messageFetch, MESSAGES_REFRESH_EVENT } from "@/lib/messages/client";
import { conversationName, MESSAGE_BODY_LIMIT, MESSAGE_REACTIONS, type DirectMessage, type InboxPage } from "@/lib/messages/contract";

type Action = { action: "edit"; body: string; version: number } |
  { action: "react"; emoji: string | null } | { action: "hide" | "withdraw" };

export function MessageActions({ id, message, viewerId, direct, handleError, onReply, onChange }: {
  id: string; message: DirectMessage; viewerId: string; direct: boolean;
  handleError: (error: unknown, fallback: string) => string;
  onReply: () => void; onChange: (message: DirectMessage | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"edit" | "hide" | "withdraw" | "forward" | null>(null);
  const [body, setBody] = useState(message.body);
  const [inbox, setInbox] = useState<InboxPage | null>(null);
  const [destination, setDestination] = useState("");
  const [forwardKey, setForwardKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [openedAt, setOpenedAt] = useState(0);
  const endpoint = `/${id}/message/${message.sequence}`;
  const mine = message.senderId === viewerId;
  const active = !message.withdrawnAt && message.kind !== "SYSTEM";
  const editable = mine && active && openedAt - new Date(message.createdAt).getTime() < 15 * 60_000;
  const forwardable = active && mine && direct && message.kind === "TEXT" && message.body.length > 0 && !message.attachments?.length;

  function reset() {
    setMode(null);
    setBody(message.body);
    setDestination("");
    setForwardKey("");
    setError("");
    setStatus("");
  }
  async function mutate(input: Action) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await messageFetch(endpoint, viewerId, { method: "PATCH", body: JSON.stringify(input) });
      onChange(input.action === "hide" ? null : await messageFetch<DirectMessage>(endpoint, viewerId));
      setOpen(false);
      window.dispatchEvent(new Event(MESSAGES_REFRESH_EVENT));
    } catch (caught) {
      setError(handleError(caught, "Could not update this message."));
    } finally {
      setBusy(false);
    }
  }
  async function choices(before?: string) {
    setBusy(true);
    setError("");
    try {
      const page = await messageFetch<InboxPage>(before ? `?before=${encodeURIComponent(before)}` : "", viewerId);
      setInbox((current) => ({ ...page, conversations: [...new Map(
        [...(before ? current?.conversations ?? [] : []), ...page.conversations].map((item) => [item.id, item]),
      ).values()] }));
    } catch (caught) {
      setError(handleError(caught, "Could not load conversations."));
    } finally {
      setBusy(false);
    }
  }
  async function forward() {
    if (!destination || busy) return;
    setBusy(true);
    setError("");
    const clientSendId = forwardKey || crypto.randomUUID();
    setForwardKey(clientSendId);
    try {
      await messageFetch(`/${id}/forward`, viewerId, { method: "POST", body: JSON.stringify({ destination, sequence: message.sequence, clientSendId }) });
      setMode(null);
      setStatus("Message forwarded.");
      window.dispatchEvent(new Event(MESSAGES_REFRESH_EVENT));
    } catch (caught) {
      setError(handleError(caught, "Could not confirm the forward. Try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (busy) return;
      if (next) { reset(); setOpenedAt(Date.now()); }
      setOpen(next);
    }}>
      <DialogTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 rounded-full text-muted-foreground sm:opacity-65 sm:group-hover/message:opacity-100 sm:focus-visible:opacity-100" aria-label="Message actions" title="Message actions"><MoreHorizontal aria-hidden="true" /></Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Message actions</DialogTitle><DialogDescription>Choose an action for this message.</DialogDescription></DialogHeader>
        {!mode && <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {active && message.body && <Button type="button" variant="outline" size="sm" onClick={() => {
              if (!navigator.clipboard) { setError("Could not copy the message."); return; }
              void navigator.clipboard.writeText(message.body).then(() => setStatus("Copied."), () => setError("Could not copy the message."));
            }}>Copy</Button>}
            {active && <Button type="button" variant="outline" size="sm" onClick={() => { setOpen(false); onReply(); }}>Reply</Button>}
            {editable && message.body && <Button type="button" variant="outline" size="sm" onClick={() => setMode("edit")}>Edit</Button>}
            {forwardable && <Button type="button" variant="outline" size="sm" onClick={() => { setMode("forward"); void choices(); }}>Forward</Button>}
            <Button type="button" variant="outline" size="sm" onClick={() => setMode("hide")}>Hide for me</Button>
            {editable && <Button type="button" variant="outline" size="sm" onClick={() => setMode("withdraw")}>Unsend</Button>}
          </div>
          {active && <div className="flex flex-wrap gap-2" role="group" aria-label="React to this message">
            {MESSAGE_REACTIONS.map((emoji) => {
              const mine = message.reactions?.some((reaction) => reaction.emoji === emoji && reaction.mine) ?? false;
              return <Button key={emoji} type="button" size="icon" variant={mine ? "secondary" : "outline"} aria-pressed={mine}
                aria-label={`React ${emoji}`} disabled={busy} onClick={() => void mutate({ action: "react", emoji: mine ? null : emoji })}>{emoji}</Button>;
            })}
          </div>}
        </div>}
        {mode === "edit" && <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void mutate({ action: "edit", body, version: message.version ?? 1 }); }}>
          <label className="block text-sm font-medium">Edit message
            <Textarea value={body} rows={3} maxLength={MESSAGE_BODY_LIMIT} readOnly={busy} onChange={(event) => setBody(event.target.value)} />
          </label>
          <Button type="submit" disabled={busy || !body.trim() || body === message.body}>Save edit</Button>
        </form>}
        {(mode === "hide" || mode === "withdraw") && <div className="space-y-2">
          <p className="text-sm">{mode === "hide" ? "Hide this message from your history?" : "Replace this message and its attachments with an unsent notice for everyone?"}</p>
          <Button type="button" variant="destructive" disabled={busy} onClick={() => void mutate({ action: mode })}>{mode === "hide" ? "Confirm hide" : "Confirm unsend"}</Button>
        </div>}
        {mode === "forward" && <div className="space-y-2">
          <label className="block text-sm font-medium">Destination
            <select value={destination} className="block w-full rounded-md border bg-background p-2" disabled={busy}
              onChange={(event) => { setDestination(event.target.value); setForwardKey(""); }}>
              <option value="">Choose a conversation</option>
              {inbox?.conversations.filter((item) => item.id !== id).map((item) => <option key={item.id} value={item.id}>{conversationName(item)}</option>)}
            </select>
          </label>
          {inbox?.older && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void choices(inbox.older!)}>Load more</Button>}
          <Button type="button" disabled={busy || !destination} onClick={() => void forward()}>Send forward</Button>
        </div>}
        {mode && <Button type="button" variant="ghost" disabled={busy} onClick={reset}>Back to actions</Button>}
        {error && <p role="alert" className="text-sm text-destructive-foreground">{error}</p>}
        {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
      </DialogContent>
    </Dialog>
  );
}
