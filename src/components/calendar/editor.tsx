import { useState, type FormEvent } from "react";
import { Bell, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { PeoplePicker } from "@/components/messages/people-picker";
import { ACCOUNT_ROLE_LABELS } from "@/lib/account/model";
import { APP_USER_ROLES } from "@/types/auth";
import { categories, priorities, repeats, taskCategories, type Draft, type Entry, type Group, type Viewer } from "@/lib/calendar/contract";
import type { Command } from "@/lib/calendar/schemas";
import { addDays } from "@/lib/calendar/time";
import styles from "./planner.module.css";

const options = [[-1, "No reminder"], [0, "At start"], [15, "15 minutes before"], [60, "1 hour before"],
  [1440, "1 day before"], [10080, "1 week before"]] as const;
export const reminderText = (value: number | null) =>
  options.find(([n]) => n === (value ?? -1))?.[1] ?? `${value} minutes before`;
export function Reminder({ value, change, shared }: { shared?: boolean; value: number | null; change: (minutes: number | null) => void }) {
  const [custom, setCustom] = useState(!options.some(([n]) => n === (value ?? -1)));
  return <div className={styles.pair}>
    <label><span className="inline-flex items-center gap-1"><Bell size={14} /> In-app reminder</span>
      <select value={custom ? "custom" : value ?? -1} onChange={(e) => {
        const v = e.target.value;
        setCustom(v === "custom");
        change(v === "custom" ? 30 : v === "-1" ? null : Number(v));
      }}>
        {options.map(([n, name]) => <option key={n} value={n}>{n === -1 && shared ? "Use organiser setting" : name}</option>)}
        <option value="custom">Custom</option>
      </select>
    </label>
    {custom && <label>Minutes before<input type="number" min={0} max={525600} required value={value ?? ""}
      onChange={(e) => change(e.target.value ? Number(e.target.value) : null)} /></label>}
  </div>;
}

const pickerError = (_error: unknown, fallback: string) => fallback;

type Props = {
  viewer: Viewer; groups: Group[]; day: string; zone: string; task: boolean; item?: Entry;
  save: (command: Command) => void; close: () => void; busy: boolean;
};

export function Editor({ viewer, groups, day, zone, task, item, save, close, busy }: Props) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState<Draft>(() => item?.edit ?? {
    title: "", description: "", location: "", link: "", category: task ? "Task" : "Event", priority: "Normal",
    start: day + (task ? "T00:00" : "T09:00"), end: task ? addDays(day, 1) + "T00:00" : day + "T10:00",
    zone, allDay: task, audience: "PRIVATE", targets: [], groupId: null, cancelled: false, reminder: null,
    repeat: "NONE", until: null, subtasks: [],
  });
  const [people, setPeople] = useState(item?.people ?? []);
  const update = (change: Partial<Draft>) => setDraft((previous) => ({ ...previous, ...change }));
  const toggleTarget = (id: string) => update({ targets: draft.targets.includes(id)
    ? draft.targets.filter((t) => t !== id) : [...draft.targets, id] });
  const startDay = draft.start?.slice(0, 10) ?? day;
  const endDay = draft.end ? addDays(draft.end.slice(0, 10), draft.allDay ? -1 : 0) : startDay;
  function setDates(start: string, end: string, allDay: boolean) {
    update({ allDay, start: start + (allDay ? "T00:00" : "T09:00"),
      end: allDay ? addDays(task ? start : end, 1) + "T00:00" : task ? start + "T09:00" : end + "T10:00" });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save(item ? { action: "update", id: item.id, revision: item.revision!, draft } : { action: "create", requestId, draft });
  }
  const editSeries = item && item.repeat !== "NONE";
  return <form onSubmit={submit} className={styles.form}>
    <div>
      <DialogTitle>{item ? editSeries ? "Edit series" : task ? "Edit task" : "Edit event" : task ? "New task" : "New event"}</DialogTitle>
      <DialogDescription className="mt-1">{editSeries ? "Changes apply to all occurrences. Task progress stays on its original date."
        : draft.audience === "PRIVATE" ? "Only you can see this item." : "Eligible recipients will see this event and receive an in-app notice."}</DialogDescription>
    </div>
    <label>Title<input required autoFocus value={draft.title} placeholder={task ? "What needs doing?" : "Event title"}
      maxLength={120} onChange={(e) => update({ title: e.target.value })} /></label>
    <div className={styles.pair}>
      {task ? <label>Task category<select value={draft.taskCategory ?? "General"} onChange={(e) => update({ taskCategory: e.target.value })}>
        {taskCategories.map((v) => <option key={v}>{v}</option>)}
      </select></label> : <label>Category<select value={draft.category} onChange={(e) => update({ category: e.target.value as Draft["category"] })}>
        {categories.filter((v) => v !== "Task").map((v) => <option key={v}>{v}</option>)}
      </select></label>}
      <label>Priority<select value={draft.priority} onChange={(e) => update({ priority: e.target.value as Draft["priority"] })}>
        {priorities.map((v) => <option key={v}>{v}</option>)}
      </select></label>
    </div>
    {task && <label className={styles.check}><input type="checkbox" checked={!draft.start}
        onChange={(e) => e.target.checked ? update({ start: null, end: null, repeat: "NONE", until: null, reminder: null })
          : setDates(day, day, true)} />Unscheduled</label>}
    {draft.start && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className={styles.check}><input type="checkbox" checked={draft.allDay}
          onChange={(e) => setDates(startDay, endDay, e.target.checked)} />{task ? "Date only" : "All day"}</label>
        <small className="text-muted-foreground">{draft.zone}</small>
      </div>
      <div className={styles.pair}>
        <label>{task ? "Due" : "Start"}<input required type={draft.allDay ? "date" : "datetime-local"}
          value={draft.allDay ? startDay : draft.start} onChange={(e) => {
            const value = e.target.value;
            if (!value) return;
            const date = value.slice(0, 10);
            if (draft.allDay) setDates(date, endDay < date ? date : endDay, true);
            else update({ start: value, end: task ? value : draft.end && draft.end > value ? draft.end
              : new Date(Date.parse(value + "Z") + 3600000).toISOString().slice(0, 16) });
          }} /></label>
        {!task && <label>End<input type={draft.allDay ? "date" : "datetime-local"} required min={draft.allDay ? startDay : draft.start}
          value={draft.allDay ? endDay : draft.end ?? ""} onChange={(e) => {
            if (e.target.value) update({ end: draft.allDay ? addDays(e.target.value, 1) + "T00:00" : e.target.value });
          }} /></label>}
      </div>
      <div className={styles.pair}>
        <label>Repeat<select value={draft.repeat} onChange={(e) => update({ repeat: e.target.value as Draft["repeat"], until: null })}>
          {repeats.map((r) => <option value={r} key={r}>{r === "NONE" ? "Does not repeat" : r[0] + r.slice(1).toLowerCase()}</option>)}
        </select></label>
        {draft.repeat !== "NONE" && <label>Repeat until (optional)<input type="date" value={draft.until ?? ""} min={startDay}
          onChange={(e) => update({ until: e.target.value || null })} /></label>}
      </div>
      <Reminder value={draft.reminder} change={(reminder) => update({ reminder })} />
    </>}
    {task ? <fieldset className="grid min-w-0 gap-2">
      <legend className="mb-1 font-medium">Subtasks</legend>
      {draft.subtasks.map((s, i) => <div key={s.id} className="flex items-center gap-1">
        <input aria-label={`Subtask ${i + 1}`} value={s.title} required maxLength={160}
          onChange={(e) => update({ subtasks: draft.subtasks.map((t) => s === t ? { ...t, title: e.target.value } : t) })} />
        <Button type="button" size="icon" variant="ghost" aria-label={`Remove subtask ${i + 1}`}
          onClick={() => update({ subtasks: draft.subtasks.filter((t) => t !== s) })}><X /></Button>
      </div>)}
      <Button type="button" variant="outline" disabled={draft.subtasks.length >= 40} onClick={() =>
        update({ subtasks: [...draft.subtasks, { id: crypto.randomUUID(), title: "" }] })}><Plus />Add subtask</Button>
    </fieldset> : <>
      <label>Audience<select aria-label="Audience" value={draft.audience} disabled={!!item}
        onChange={(e) => { update({ audience: e.target.value as Draft["audience"], groupId: null, targets: [] }); setPeople([]); }}>
        <option value="PRIVATE">Private · only me</option><option value="INVITED">Invite people</option>
        {!!groups.length && <option value="GROUP">Messaging group</option>}
        {viewer.role === "ADMINISTRATOR" && <optgroup label="Official events">
          <option value="ALL">All users</option><option value="ROLES">Selected roles</option>
          <option value="PROGRAMME">Enrolled students by programme</option><option value="USERS">Selected users</option>
        </optgroup>}
      </select></label>
      {draft.audience === "GROUP" && <label>Group<select required disabled={!!item} value={draft.groupId ?? ""}
        onChange={(e) => update({ groupId: e.target.value || null })}>
        <option value="">Choose a group</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select></label>}
      {["PROGRAMME", "ROLES"].includes(draft.audience) && <fieldset className="flex flex-wrap gap-3">
        <legend className="sr-only">Recipients</legend>
        {(draft.audience === "PROGRAMME" ? ["MPHIL", "PHD"] as const : APP_USER_ROLES).map((id) =>
          <label className={styles.check} key={id}><input type="checkbox" checked={draft.targets.includes(id)} onChange={() => toggleTarget(id)} />
            {id === "MPHIL" ? "MPhil" : id === "PHD" ? "PhD" : ACCOUNT_ROLE_LABELS[id]}</label>)}
      </fieldset>}
      {["INVITED", "USERS"].includes(draft.audience) && <div>
        <div className="mb-2 flex flex-wrap gap-1">{people.map((p) => <Button key={p.id} type="button" size="sm" variant="secondary"
          onClick={() => { setPeople(people.filter((v) => v !== p)); toggleTarget(p.id); }}>{p.displayName}<X /></Button>)}</div>
        <PeoplePicker endpoint="/recipients" viewerId={viewer.userId} handleError={pickerError} selected={people} disabled={people.length >= 50}
          onPick={(p) => { setPeople(draft.targets.includes(p.id) ? people.filter((v) => v.id !== p.id) : [...people, p]); toggleTarget(p.id); }} />
      </div>}
      <label>Location<input maxLength={180} value={draft.location} onChange={(e) => update({ location: e.target.value })} /></label>
    </>}
    <label>Meeting or resource link<input type="url" pattern="https://.*" title="Enter an HTTPS link" value={draft.link} maxLength={1024} placeholder="https://"
      onChange={(e) => update({ link: e.target.value })} /></label>
    <label>Description<textarea value={draft.description} maxLength={2000} rows={2} onChange={(e) => update({ description: e.target.value })} /></label>
    {item && !task && <label className={styles.check}><input type="checkbox" checked={draft.cancelled}
      onChange={(e) => update({ cancelled: e.target.checked })} />Mark as cancelled</label>}
    <div className={styles.actions}>
      <Button type="button" variant="outline" onClick={close} disabled={busy}>Cancel</Button>
      <Button type="submit" disabled={busy}>{busy ? "Saving…" : item ? "Save changes" : task ? "Create task" : "Create event"}</Button>
    </div>
  </form>;
}
