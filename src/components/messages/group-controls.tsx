"use client";

import { LoadingStatus, SkeletonRows } from "@/components/dashboard/dashboard-skeletons";
import { useState, type FormEvent } from "react";
import { ChevronRight, UsersRound, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { messageFetch, MESSAGES_REFRESH_EVENT } from "@/lib/messages/client";
import type { ConversationSummary, GroupDetails, GroupScope, MessageGroup, MessageRecipient } from "@/lib/messages/contract";
import type { AppUserRole } from "@/types/auth";
import { fileUrl, uploadMessageFile } from "./attachments";
import { PeoplePicker } from "./people-picker";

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


export function canCreateChatGroup(role: AppUserRole) {
  return role === "SUPERVISOR" || role === "ADMINISTRATOR" || role === "HOD";
}

export function CreateGroupForm({ viewerRole, viewerId, handleError, onCreate, onBack, onSubmitting }: Controls & {
  viewerRole: AppUserRole; onCreate: (conversation: ConversationSummary) => void; onBack: () => void; onSubmitting: (busy: boolean) => void;
}) {
  const [scope, setScope] = useState<GroupScope>(viewerRole === "SUPERVISOR" ? "SUPERVISION" : "COMMITTEE");
  const [fields, setFields] = useState<GroupFields>({ name: "", description: "" });
  const [members, setMembers] = useState<MessageRecipient[]>([]);
  const [details, setDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toggleMember = (member: MessageRecipient) => setMembers((current) => current.some(({ id }) => id === member.id)
    ? current.filter(({ id }) => id !== member.id) : [...current, member]);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (busy || !fields.name.trim() || !members.length) return;
    setBusy(true);
    onSubmitting(true);
    setError("");
    try {
      const conversation = await messageFetch<ConversationSummary>("/groups", viewerId, {
        method: "POST", body: JSON.stringify({ ...fields, scope, memberIds: members.map(({ id }) => id) }),
      });
      onCreate(conversation);
    } catch (caught) {
      setError(handleError(caught, "Could not create the group."));
    } finally {
      setBusy(false);
      onSubmitting(false);
    }
  }

  if (!details) return (
    <div className="space-y-3">
      {viewerRole !== "SUPERVISOR" && <label className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">Group type
        <select className="rounded-lg border bg-background px-3 py-2" value={scope} onChange={(event) => { setScope(event.target.value as GroupScope); setMembers([]); }}>
          <option value="COMMITTEE">Staff committee</option>
          <option value="COHORT">Cohort</option>
        </select>
      </label>}
      <p className="text-sm text-muted-foreground">
        {scope === "SUPERVISION" ? "Choose students assigned to you or eligible staff."
          : scope === "COMMITTEE" ? "Choose staff members for this committee." : "Choose active students or staff for this cohort."}
      </p>
      {members.length > 0 && <ul className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto" aria-label="Selected members">
        {members.map((member) => <li key={member.id}>
          <button type="button" aria-label={"Remove " + member.displayName} onClick={() => toggleMember(member)}
            className="flex max-w-full items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/15">
            <span className="break-all">{member.displayName}</span><X size={13} aria-hidden />
          </button>
        </li>)}
      </ul>}
      <PeoplePicker key={scope} endpoint={"/groups?scope=" + scope} viewerId={viewerId} handleError={handleError}
        selected={members} disabled={members.length >= 49} onPick={toggleMember} />
      <div className="flex items-center justify-between gap-2 border-t pt-3">
        <Button type="button" variant="ghost" onClick={onBack}>Back</Button>
        <Button type="button" disabled={!members.length} onClick={() => { setError(""); setDetails(true); }}>
          Next ({members.length})<ChevronRight size={16} aria-hidden />
        </Button>
      </div>
    </div>
  );

  return (
    <form className="space-y-4" onSubmit={(event) => void create(event)}>
      <p className="text-sm text-muted-foreground">{groupLabels[scope]} · {members.length} {members.length === 1 ? "member selected" : "members selected"}</p>
      <fieldset disabled={busy}><Fields value={fields} onChange={setFields} /></fieldset>
      {error && <p role="alert" className="text-sm text-destructive-foreground">{error}</p>}
      <div className="flex flex-wrap justify-between gap-2 border-t pt-3">
        <Button type="button" variant="ghost" disabled={busy} onClick={() => setDetails(false)}>Back</Button>
        <Button type="submit" disabled={busy || !fields.name.trim()}>{busy ? "Creating…" : "Create group"}</Button>
      </div>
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
      <DialogTrigger asChild><Button type="button" size="icon" variant="ghost" className="size-9 rounded-full" aria-label="Group info" title="Group info"><UsersRound aria-hidden /></Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{group.name}</DialogTitle><DialogDescription>{groupLabels[group.scope]} group</DialogDescription></DialogHeader>
        {!details && busy && <LoadingStatus label="Loading group details"><SkeletonRows avatar /></LoadingStatus>}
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
              <PeoplePicker key={details.members.map((member) => member.id).join(",")} viewerId={viewerId} handleError={handleError}
                endpoint={"/groups?scope=" + group.scope + "&conversationId=" + encodeURIComponent(id)} unavailable={details.members.map((member) => member.id)} disabled={busy} onPick={(member) => void change({ action: "add", userId: member.id })} />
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
        {error && <p role="alert" className="text-sm text-destructive-foreground">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
