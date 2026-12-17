"use client";

import { LoadingStatus, SkeletonRows } from "@/components/dashboard/dashboard-skeletons";
import { useEffect, useId, useState } from "react";
import { Check, ChevronRight, Search } from "lucide-react";

import { messageFetch } from "@/lib/messages/client";
import { MESSAGE_SEARCH_MIN, type MessageRecipient } from "@/lib/messages/contract";
import { cn } from "@/lib/utils";
import { ChatAvatar, chatRoleNames } from "./chat-avatar";

export function PeoplePicker({ endpoint, viewerId, handleError, onPick, selected, disabled, unavailable = [] }: {
  endpoint: string; viewerId: string; handleError: (error: unknown, fallback: string) => string;
  onPick: (recipient: MessageRecipient) => void; selected?: MessageRecipient[]; disabled?: boolean; unavailable?: string[];
}) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ url: string; people: MessageRecipient[]; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const name = query.trim();
  const url = name.length >= MESSAGE_SEARCH_MIN ? endpoint + (endpoint.includes("?") ? "&" : "?") + "name=" + encodeURIComponent(name) : endpoint;

  useEffect(() => {
    const request = new AbortController();
    const timer = setTimeout(() => {
      void messageFetch<{ recipients: MessageRecipient[] }>(url, viewerId, { signal: request.signal })
        .then(({ recipients }) => { if (!request.signal.aborted) setResult({ url, people: recipients }); })
        .catch((error) => {
          if (!request.signal.aborted) setResult({ url, people: [], error: handleError(error, "Could not load people.") });
        });
    }, url === endpoint ? 0 : 380);
    return () => { clearTimeout(timer); request.abort(); };
  }, [endpoint, url, viewerId, handleError, retry]);

  const ready = result?.url === url;
  const people = (ready ? result.people : []).filter(({ id, displayName }) => !unavailable.includes(id) &&
    (name.length >= MESSAGE_SEARCH_MIN || displayName.toLocaleLowerCase().includes(name.toLocaleLowerCase())));
  return (
    <div className="min-w-0">
      <label className="sr-only" htmlFor={inputId}>{selected ? "Find eligible members" : "Find a recipient"}</label>
      <div className="flex items-center gap-2.5 rounded-xl border bg-muted/40 px-3 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
        <Search size={17} className="shrink-0 text-muted-foreground" aria-hidden />
        <input id={inputId} type="search" autoComplete="off" value={query} maxLength={80} placeholder="Search people"
          className="min-h-11 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          onChange={(event) => setQuery(event.target.value)} />
      </div>
      {!ready && <LoadingStatus label="Finding people" className="px-2"><SkeletonRows avatar /></LoadingStatus>}
      {ready && result.error && <div className="px-2 py-3 text-sm">
        <p role="alert" className="text-destructive-foreground">{result.error}</p>
        <button type="button" className="mt-2 font-medium text-primary underline" onClick={() => { setResult(null); setRetry((x) => x + 1); }}>Try again</button>
      </div>}
      {ready && !result.error && !people.length && <p role="status" className="px-2 py-5 text-sm text-muted-foreground">No eligible people found.</p>}
      {people.length > 0 && <ul aria-label={selected ? "Eligible members" : "Recipient results"} className="mt-2 max-h-64 space-y-0.5 overflow-y-auto overscroll-contain">
        {people.map((person) => {
          const picked = selected?.some(({ id }) => id === person.id);
          return <li key={person.id}>
            <button type="button" aria-pressed={selected ? Boolean(picked) : undefined}
              disabled={disabled && !picked} onClick={() => onPick(person)}
              className={cn("flex min-h-14 w-full min-w-0 items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50", picked && "bg-primary/10")}>
              <ChatAvatar name={person.displayName} className="size-9" />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold">{person.displayName}</span>
                <span className="block text-xs text-muted-foreground">{chatRoleNames[person.role]}</span>
              </span>
              {selected ? <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full border", picked && "border-primary bg-primary text-primary-foreground")}>
                {picked && <Check size={13} />}
              </span> : <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
            </button>
          </li>;
        })}
      </ul>}
    </div>
  );
}
