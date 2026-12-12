import { useState } from "react";
import { CalendarDays, MapPin, ArrowUpRight, Bell, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Entry } from "@/lib/calendar/contract";
import type { Command } from "@/lib/calendar/schemas";
import { Reminder, reminderText } from "./editor";
import { label, timeLabel } from "./dates";
import styles from "./planner.module.css";

export function taskProgress(item: Entry, done: boolean, checked = item.checked ?? []): Command {
  return { action: "progress", id: item.id, revision: item.revision!, day: item.repeat === "NONE" ? "" : item.occurrence, checked, done };
}

export function Details({ item, zone, now, edit, save, busy }: {
  item: Entry; zone: string; now: number; edit: () => void; save: (command: Command) => void; busy: boolean;
}) {
  const [deleting, setDeleting] = useState(false);
  const initialMinutes = item.watchKey ? item.override ?? null : item.reminder;
  const [minutes, setMinutes] = useState(initialMinutes);
  const [checked, setChecked] = useState(item.checked ?? []);
  const task = item.category === "Task";
  const done = item.status === "Completed";
  const series = item.repeat !== "NONE";
  const academic = item.source === "Academic";
  const date = item.day && label(item.day, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const canWatch = (academic || item.watchKey) && item.start && ["Open", "Returned"].includes(item.status) && Date.parse(item.start) > now;
  return <div className={styles.form}>
    <div className="pr-6">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-semibold text-primary">
        {item.source} · {item.taskCategory ?? item.category} · {item.status}{item.priority === "High" && " · High priority"}
      </div>
      <DialogTitle className="text-xl">{item.title}</DialogTitle>
      <DialogDescription className="mt-1">{item.attribution}{series && " · Repeats " + item.repeat.toLowerCase()}</DialogDescription>
    </div>
    <div className="flex gap-3 border-y py-3">
      <CalendarDays size={18} className="shrink-0 text-primary" />
      <span>{date}{item.lastDay !== item.day && " – " + label(item.lastDay)}{date && <br />}
        {timeLabel(item, zone)}{!item.allDay && item.start && " · " + zone}</span>
    </div>
    {item.location && <p className="flex gap-2"><MapPin className="shrink-0" size={18} />{item.location}</p>}
    {item.description && <p className="whitespace-pre-wrap">{item.description}</p>}
    {item.link && <a href={item.link} className="inline-flex items-center gap-1 font-medium text-primary underline"
      target={academic ? undefined : "_blank"} rel="noopener noreferrer">
      {academic ? "Open academic record" : "Open " + new URL(item.link).hostname}<ArrowUpRight size={15} />
    </a>}
    {canWatch ? <form className="grid gap-3" onSubmit={(e) => {
      e.preventDefault(); save({ action: "watch", key: item.watchKey ?? item.id, minutes });
    }}>
      <Reminder value={minutes} change={setMinutes} shared={!!item.watchKey} />
      {item.watchKey && <p className="text-xs text-muted-foreground">Only for this occurrence. Organiser setting · {reminderText(item.reminder)}</p>}
      <Button disabled={busy || minutes === initialMinutes} variant="outline">Save reminder</Button>
    </form> : item.reminder !== null && <p className="flex items-center gap-2"><Bell size={16} />{reminderText(item.reminder)}</p>}
    {task && !!item.edit?.subtasks.length && <fieldset className="grid gap-2">
      <legend className="mb-2 font-semibold">Subtasks</legend>
      {item.edit.subtasks.map((s) => <label key={s.id} className={styles.check}>
        <input type="checkbox" checked={checked.includes(s.id)} onChange={(e) =>
          setChecked(e.target.checked ? [...checked, s.id] : checked.filter((id) => id !== s.id))} />{s.title}
      </label>)}
      <Button variant="outline" disabled={busy} onClick={() => save(taskProgress(item, done, checked))}>Save subtasks</Button>
    </fieldset>}
    {item.edit && (deleting ? <>
      <p role="alert">Delete {series ? "the entire series" : "this item"}? This cannot be undone.</p>
      <div className={styles.actions}>
        <Button variant="outline" disabled={busy} onClick={() => setDeleting(false)}>Keep</Button>
        <Button variant="destructive" disabled={busy} onClick={() => save({ action: "delete", id: item.id, revision: item.revision! })}>Confirm deletion</Button>
      </div>
    </> : <div className={styles.actions}>
      <Button variant="ghost" className="mr-auto text-destructive-foreground" disabled={busy} onClick={() => setDeleting(true)}><Trash2 />Delete</Button>
      <Button variant="outline" disabled={busy} onClick={edit}><Pencil />{series ? "Edit series" : !item.day ? "Schedule or edit" : "Edit"}</Button>
      {task && <Button disabled={busy} onClick={() => save(taskProgress(item, !done, checked))}>{done ? "Reopen" : "Complete"}</Button>}
    </div>)}
  </div>;
}
