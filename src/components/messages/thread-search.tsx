"use client";

import { LoadingStatus, SkeletonRows } from "@/components/dashboard/dashboard-skeletons";
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { messageFetch } from "@/lib/messages/client";
import type { DirectMessage, MessageRecipient } from "@/lib/messages/contract";

type Filters = { query?: string; senderId?: string; before?: string; after?: string; media?: string };
type SearchResults = { messages: DirectMessage[]; older: number | null };

export function ThreadSearch({ id, viewerId, participants, handleError, onJump }: {
  id: string; viewerId: string; participants: MessageRecipient[]; handleError: (error: unknown, fallback: string) => string;
  onJump: (sequence: number) => Promise<void>;
}) {
  const searchId = useId();
  const [results, setResults] = useState<SearchResults | null>(null);
  const [filters, setFilters] = useState<Filters>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function search(input: Filters, cursor?: number) {
    setBusy(true);
    setError("");
    try {
      const page = await messageFetch<SearchResults>(`/${id}/search`, viewerId, {
        method: "POST", body: JSON.stringify({ ...input, cursor }),
      });
      setResults((current) => ({ ...page, messages: [...(cursor ? current?.messages ?? [] : []), ...page.messages] }));
      setFilters(input);
    } catch (caught) {
      setError(handleError(caught, "Could not search this conversation."));
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const input = Object.fromEntries([...fields.entries()].filter(([, value]) => typeof value === "string" && value.trim())) as Filters;
    if (!Object.keys(input).length) { setError("Enter text or choose a search filter."); return; }
    setResults(null);
    void search(input);
  }
  return (
    <div>
      <form className="space-y-3" onSubmit={submit}>
        <label htmlFor={searchId} className="text-sm font-medium">Message text</label>
        <Input id={searchId} name="query" type="search" maxLength={150} minLength={2} />
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">Sender
            <select name="senderId" className="block w-full rounded border bg-background p-2">
              <option value="">Anyone</option>
              <option value={viewerId}>You</option>
              {participants.filter(({ id: userId }) => userId !== viewerId).map((participant) =>
                <option key={participant.id} value={participant.id}>{participant.displayName}</option>)}
            </select>
          </label>
          <label className="text-sm">Content
            <select name="media" className="block w-full rounded border bg-background p-2">
              <option value="">Any type</option><option value="document">Documents</option><option value="image">Images</option>
              <option value="audio">Voice notes</option><option value="link">Links</option>
            </select>
          </label>
          <label className="text-sm">On or after <Input name="after" type="date" /></label>
          <label className="text-sm">Before <Input name="before" type="date" /></label>
        </div>
        <Button type="submit" size="sm" variant="outline" disabled={busy}>Search messages</Button>
      </form>
      {busy && !results && <LoadingStatus label="Searching messages"><SkeletonRows /></LoadingStatus>}
      {busy && results && <p role="status" className="mt-2 text-sm text-muted-foreground">Searching…</p>}
      {error && <p role="alert" className="mt-2 text-sm text-destructive-foreground">{error}</p>}
      {results?.messages.length === 0 && <p role="status" className="mt-2 text-sm text-muted-foreground">No matching messages.</p>}
      {results && results.messages.length > 0 && <ul className="mt-2 max-h-56 divide-y overflow-y-auto" aria-label="Message search results">
        {results.messages.map((message) => <li key={message.sequence}>
          <Button type="button" size="sm" variant="ghost" className="block h-auto w-full whitespace-normal text-left" onClick={() => void onJump(message.sequence)}>
            <span className="block font-medium">{message.senderName} · {new Date(message.createdAt).toLocaleDateString()}</span>
            <span className="block">{message.body.slice(0, 120) || message.attachments?.map(({ name }) => name).join(", ") || "Open message"}</span>
          </Button>
        </li>)}
      </ul>}
      {results?.older && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void search(filters, results.older!)}>More results</Button>}
    </div>
  );
}
