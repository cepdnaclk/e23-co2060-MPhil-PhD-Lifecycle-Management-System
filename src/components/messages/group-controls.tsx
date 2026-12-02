"use client";

import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { messageFetch, MESSAGES_REFRESH_EVENT } from "@/lib/messages/client";
import type { ConversationSummary, GroupDetails, GroupScope, MessageGroup, MessageRecipient } from "@/lib/messages/contract";
import type { AppUserRole } from "@/types/auth";
import { fileUrl, uploadMessageFile } from "./attachments";

export const groupLabels: Record<GroupScope, string> = {
  SUPERVISION: "Supervision",
  COHORT: "Cohort",
  COMMITTEE: "Staff committee",
};

type Controls = { viewerId: string; handleError: (error: unknown, fallback: string) => string };
type GroupFields = { name: string; description: string };
type GroupAction = { action: "details"; name: string; description: string | null; imageId?: string | null } |
  { action: "add" | "remove" | "transfer"; userId: string } | { action: "manager"; userId: string; enabled: boolean } | { action: "leave" };

function Fields({ value, onChange }: { value: GroupFields; onChange: (value: GroupFields) => void }) {
  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium">Group name
        <Input required maxLength={100} value={value.name} onChange={(event) => onChange({ ...value, name: event.target.value })} />
      </label>
      <label className="block text-sm font-medium">Description
        <Textarea rows={2} maxLength={500} value={value.description} onChange={(event) => onChange({ ...value, description: event.target.value })} />
      </label>
    </div>
  );
}

function Candidates({ viewerId, handleError, scope, conversationId, excluded, onPick, disabled }: Controls & {
  scope: GroupScope; conversationId?: string; excluded?: string[]; onPick: (recipient: MessageRecipient) => void; disabled: boolean;
}) {
  const field = useId();
  const [name, setName] = useState("");
  const [results, setResults] = useState<MessageRecipient[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function find() {
    if (name.trim().length < 3 || busy || disabled) return;
    const query = new URLSearchParams({ scope, name: name.trim() });
    if (conversationId) query.set("conversationId", conversationId);
    setBusy(true);
    setError("");
    try {
      const { recipients } = await messageFetch<{ recipients: MessageRecipient[] }>(`/groups?${query}`, viewerId);
      setResults(recipients);
    } catch (caught) {
      setError(handleError(caught, "Could not find eligible members."));
    } finally {
      setBusy(false);
    }
  }
  const available = results?.filter((recipient) => !excluded?.includes(recipient.id));
  return (
    <div className="space-y-1.5">
      <label htmlFor={field} className="text-sm font-medium">Find eligible members</label>
      <div className="flex gap-2">
        <Input id={field} type="search" autoComplete="off" maxLength={80} placeholder="Start of display name" value={name}
          disabled={busy || disabled}
          onChange={(event) => { setName(event.target.value); setResults(null); }}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void find(); } }} />
        <Button type="button" variant="outline" disabled={busy || disabled || name.trim().length < 3} onClick={() => void find()}>Search</Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {busy && <p role="status" className="text-sm text-muted-foreground">Searching…</p>}
      {available?.length === 0 && <p role="status" className="text-sm text-muted-foreground">No eligible members found.</p>}
      {available && available.length > 0 && <ul className="max-h-48 divide-y overflow-auto rounded-md border">
        {available.map((recipient) => <li key={recipient.id}>
          <Button type="button" variant="ghost" className="h-auto w-full justify-start whitespace-normal text-left" disabled={disabled} onClick={() => onPick(recipient)}>
            Add {recipient.displayName}
          </Button>
        </li>)}
      </ul>}
    </div>
  );
}

export function NewGroup({ viewerRole, viewerId, handleError, onCreate }: Controls & {
  viewerRole: AppUserRole; onCreate: (conversation: ConversationSummary) => void;
}) {
  const [open, setOpen] = useState(false);
  if (viewerRole !== "SUPERVISOR" && viewerRole !== "ADMINISTRATOR" && viewerRole !== "HOD") return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="outline">New group</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>New group</DialogTitle><DialogDescription>Choose the group type and invite eligible members.</DialogDescription></DialogHeader>
        {open && <CreateGroupForm viewerRole={viewerRole} viewerId={viewerId} handleError={handleError} onCreate={(conversation) => { setOpen(false); onCreate(conversation); }} />}
      </DialogContent>
    </Dialog>
  );
}

function CreateGroupForm({ viewerRole, viewerId, handleError, onCreate }: Controls & {
  viewerRole: AppUserRole; onCreate: (conversation: ConversationSummary) => void;
}) {
  const [scope, setScope] = useState<GroupScope>(viewerRole === "SUPERVISOR" ? "SUPERVISION" : "COMMITTEE");
  const [fields, setFields] = useState<GroupFields>({ name: "", description: "" });
  const [members, setMembers] = useState<MessageRecipient[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function create(event: FormEvent) {
    event.preventDefault();
    if (busy || !fields.name.trim() || !members.length) return;
    setBusy(true);
    setError("");
    try {
      const conversation = await messageFetch<ConversationSummary>("/groups", viewerId, {
        method: "POST", body: JSON.stringify({ ...fields, scope, memberIds: members.map(({ id }) => id) }),
      });
      window.dispatchEvent(new Event(MESSAGES_REFRESH_EVENT));
      onCreate(conversation);
    } catch (caught) {
      setError(handleError(caught, "Could not create the group."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="space-y-3" onSubmit={(event) => void create(event)}>
      <fieldset disabled={busy} className="space-y-3">
        <label className="block text-sm font-medium">Group type
          <select className="block w-full rounded-md border bg-background p-2" value={scope} onChange={(event) => { setScope(event.target.value as GroupScope); setMembers([]); }}>
            {(viewerRole === "SUPERVISOR" ? ["SUPERVISION"] as const : ["COMMITTEE", "COHORT"] as const)
              .map((value) => <option key={value} value={value}>{groupLabels[value]}</option>)}
          </select>
        </label>
        <Fields value={fields} onChange={setFields} />
        <Candidates key={scope} viewerId={viewerId} handleError={handleError} scope={scope} excluded={members.map(({ id }) => id)}
          disabled={busy || members.length >= 49} onPick={(member) => setMembers((current) => [...current, member])} />
        {members.length > 0 && <ul className="flex flex-wrap gap-2" aria-label="Selected members">
          {members.map((member) => <li key={member.id}>
            <Button type="button" size="sm" variant="outline" onClick={() => setMembers((current) => current.filter(({ id }) => id !== member.id))}>
              Remove {member.displayName}
            </Button>
          </li>)}
        </ul>}
      </fieldset>
      <Button type="submit" disabled={busy || !fields.name.trim() || !members.length}>{busy ? "Creating…" : "Create group"}</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  );
}

export function GroupSettings({ group, id, viewerId, handleError, onLeave, filesEnabled }: Controls & {
  group: MessageGroup; id: string; onLeave: () => void; filesEnabled: boolean;
}) {
  const [details, setDetails] = useState<GroupDetails | null>(null);
  const [fields, setFields] = useState<GroupFields>({ name: group.name, description: group.description ?? "" });
  const [confirmation, setConfirmation] = useState<{ label: string; action: GroupAction } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const endpoint = `/${id}/group`;

  async function load() {
    const result = await messageFetch<GroupDetails>(endpoint, viewerId);
    setDetails(result);
    setFields({ name: result.group.name, description: result.group.description ?? "" });
    setImage(null);
    setRemoveImage(false);
  }
  async function open() {
    setDetails(null);
    setConfirmation(null);
    setError("");
    setBusy(true);
    try { await load(); }
    catch (caught) { setError(handleError(caught, "Could not load group details.")); }
    finally { setBusy(false); }
  }
  async function change(action: GroupAction) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (action.action === "details" && image) {
        const uploaded = await uploadMessageFile(id, viewerId, image, AbortSignal.timeout(50_000), () => undefined);
        action = { ...action, imageId: uploaded.id };
      }
      await messageFetch(endpoint, viewerId, { method: "PATCH", body: JSON.stringify(action) });
      setConfirmation(null);
      window.dispatchEvent(new Event(MESSAGES_REFRESH_EVENT));
      if (action.action === "leave") onLeave();
      else await load();
    } catch (caught) {
      setError(handleError(caught, "Could not update the group."));
    } finally {
      setBusy(false);
    }
  }
  const owner = details?.group.ownerUserId;
  const mayTransfer = owner === viewerId || Boolean(details?.group.canManage && !details?.members.some(({ id: memberId }) => memberId === owner));
  return (
    <Dialog onOpenChange={(visible) => { if (visible) void open(); }}>
      <DialogTrigger asChild><Button type="button" size="sm" variant="outline">Group info</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{group.name}</DialogTitle><DialogDescription>{groupLabels[group.scope]} group</DialogDescription></DialogHeader>
        {!details && busy && <p role="status" className="text-sm">Loading group details…</p>}
        {details && <div className="space-y-4">
          {/* Group images use the same session-bound download route as attachments. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {details.group.imageId && <img src={fileUrl(id, details.group.imageId)} className="max-h-36 max-w-full rounded object-contain" alt="" />}
          {details.group.canManage ? (
            <>
              <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void change({ action: "details", name: fields.name, description: fields.description || null, imageId: removeImage ? null : undefined }); }}>
                <fieldset disabled={busy}><Fields value={fields} onChange={setFields} /></fieldset>
                {filesEnabled && <label className="block text-sm font-medium">Group image
                  <Input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" disabled={busy} onChange={(event) => {
                    setImage(event.target.files?.[0] ?? null);
                    setRemoveImage(false);
                  }} />
                </label>}
                {filesEnabled && details.group.imageId && <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" disabled={busy || Boolean(image)} checked={removeImage} onChange={(event) => setRemoveImage(event.target.checked)} />
                  Remove group image
                </label>}
                <Button type="submit" size="sm" disabled={busy || !fields.name.trim()}>Save details</Button>
              </form>
              <Candidates viewerId={viewerId} handleError={handleError} scope={group.scope} conversationId={id}
                excluded={details.members.map((member) => member.id)} disabled={busy} onPick={(member) => void change({ action: "add", userId: member.id })} />
            </>
          ) : details.group.description && <p className="whitespace-pre-wrap text-sm">{details.group.description}</p>}
          <ul className="max-h-64 divide-y overflow-auto rounded-md border" aria-label="Group members">
            {details.members.map((member) => <li key={member.id} className="space-y-1 p-2 text-sm">
              <p className="font-medium">{member.displayName}{member.id === owner ? " (owner)" : member.canManage ? " (manager)" : ""}</p>
              <div className="flex flex-wrap gap-1">
                {owner === viewerId && member.id !== viewerId && member.role !== "STUDENT" &&
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void change({ action: "manager", userId: member.id, enabled: !member.canManage })}>
                    {member.canManage ? "Remove manager role" : "Make manager"}
                  </Button>}
                {mayTransfer && member.canManage && member.id !== owner && (owner === viewerId || member.id === viewerId) &&
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmation({ label: `Transfer ownership to ${member.displayName}?`, action: { action: "transfer", userId: member.id } })}>Transfer ownership</Button>}
                {details.group.canManage && member.id !== viewerId && member.id !== owner &&
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmation({ label: `Remove ${member.displayName} from the group?`, action: { action: "remove", userId: member.id } })}>Remove member</Button>}
              </div>
            </li>)}
          </ul>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirmation({ label: "Leave this group? You will lose access to its history.", action: { action: "leave" } })}>Leave group</Button>
          {confirmation && <div className="space-y-2 rounded-md border p-3" role="group" aria-label="Confirm group change">
            <p className="text-sm">{confirmation.label}</p>
            <Button type="button" size="sm" disabled={busy} onClick={() => void change(confirmation.action)}>Confirm</Button>{" "}
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmation(null)}>Cancel</Button>
          </div>}
        </div>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
