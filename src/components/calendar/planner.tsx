"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { CalendarSkeleton } from "./calendar-skeleton";
import { CalendarDays, Check, CheckSquare, ChevronLeft, ChevronRight, Circle, Clock3,
  GraduationCap, Landmark, ListChecks, Plus, Repeat2, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { readAppearanceMarker } from "@/lib/account/appearance";
import { secureFetch } from "@/lib/security/client-request";
import { sources, taskCategories, type CalendarPage, type Entry, type Viewer } from "@/lib/calendar/contract";
import type { Command } from "@/lib/calendar/schemas";
import { addDays, wall } from "@/lib/calendar/time";
import { canMove, finished, keyOf, label, moveDraft, sameDay, shiftMonth, shortDay, timeLabel, views, windowFor, type View } from "./dates";
import { Details, taskProgress } from "./details";
import { Editor } from "./editor";
import styles from "./planner.module.css";

type Panel = { mode: "details"; item: Entry } | { mode: "edit"; task: boolean; item?: Entry };
type Props = { viewer: Viewer; session: string; initial?: string };
const filters = ["All items", "Events", "Tasks", "Deadlines", "Overdue", "Completed", "Unscheduled", "High priority"];
const icons = { Academic: GraduationCap, Group: Users, Faculty: Landmark, Programme: GraduationCap, Shared: Users, Personal: Circle };

function matches(item: Entry, filter: string) {
  switch (filter) {
    case "Events": return item.category !== "Task";
    case "Tasks": return item.category === "Task";
    case "Deadlines": return item.category === "Deadline";
    case "Unscheduled": return !item.day;
    case "High priority": return item.priority === "High";
    default: return filter === "All items" || filter === item.status;
  }
}

export function Planner(props: Props) {
  const [local, setLocal] = useState<{ zone: string; today: string; now: number }>();
  useEffect(() => {
    function refresh() {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setLocal({ zone, today: wall(new Date(), zone).slice(0, 10), now: Date.now() });
    }
    refresh();
    const timer = setInterval(refresh, 30_000);
    return () => clearInterval(timer);
  }, []);
  return local ? <CalendarWorkspace {...props} {...local} /> : <CalendarSkeleton />;
}

function CalendarWorkspace({ viewer, session, initial, zone, today, now }: Props & { zone: string; today: string; now: number }) {
  const [date, setDate] = useState(initial ?? today);
  const [view, setView] = useState<View>("Month");
  const [query, setQuery] = useState("");
  const [taskCategory, setTaskCategory] = useState("");
  const [source, setSource] = useState("All sources");
  const [filter, setFilter] = useState(filters[0]);
  const [panel, setPanel] = useState<Panel>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [feedback, setFeedback] = useState("");
  const [drag, setDrag] = useState<Entry>();
  const [limit, setLimit] = useState(50);
  const returnFocus = useRef<HTMLElement | null>(null);
  const { from, to, days } = windowFor(view, date);
  const params = new URLSearchParams({ from, to, zone, published: view === "Published" ? "yes" : "no" });
  const url = "/api/calendar?" + params;
  async function request(path: string, input?: Command) {
    if (session !== readAppearanceMarker(document.cookie)) throw new Error("Your session changed. Reload the page.");
    const response = await secureFetch(path, {
      method: input ? "POST" : "GET", cache: "no-store", signal: AbortSignal.timeout(20_000),
      headers: { "x-calendar-viewer": viewer.userId, "Content-Type": "application/json" },
      body: input && JSON.stringify(input),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload) throw new Error(payload?.error ?? "Calendar unavailable. Try again.");
    return payload;
  }
  const { data, error, mutate } = useSWR<CalendarPage, Error>([url, session], () => request(url),
    { refreshInterval: 30_000, dedupingInterval: 1000, errorRetryCount: 2 });
  const entries = (data?.entries ?? []).filter((e) =>
    (source === "All sources" || e.source === source) && matches(e, filter) &&
    (!taskCategory || e.taskCategory === taskCategory) &&
    [e.title, e.taskCategory, e.category, e.attribution, e.description, e.location].join(" ").toLowerCase().includes(query.trim().toLowerCase()) &&
    (view !== "Tasks" || e.category === "Task") &&
    (view !== "Upcoming" || (!finished(e) && !!e.start && (e.allDay ? e.lastDay >= today : Date.parse(e.end ?? e.start) >= now))));
  const selected = entries.filter((e) => sameDay(e, date));
  const inbox = entries.filter((e) => !e.day);
  const grid = view === "Week" || view === "Month";
  const restricted = !!taskCategory || !!query || filter !== filters[0] || source !== "All sources";

  useEffect(() => {
    if (!busy && panel?.item && (error || (data && !data.entries.some((item) => keyOf(item) === keyOf(panel.item!))))) {
      setPanel(undefined);
      setFeedback("The item is no longer available.");
    }
  }, [busy, data, error, panel]);

  function show(value?: Panel) {
    if (!panel && value) returnFocus.current = document.activeElement as HTMLElement;
    setPanel(value);
    setProblem("");
    setFeedback("");
  }
  async function save(input: Command) {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      await request("/api/calendar", input);
      await mutate();
      show();
      setFeedback(input.action === "delete" ? "Deleted" : "Saved");
      if (input.action === "create" || input.action === "update") {
        const d = input.draft;
        if (!d.start) change("Tasks");
        else if (input.action === "create" || d.repeat === "NONE") setDate(d.start.slice(0, 10));
        if (input.action === "create" && ["PROGRAMME", "ROLES", "USERS", "ALL"].includes(d.audience)) change("Published");
      }
    } catch (caught) {
      setProblem(caught instanceof Error ? caught.message : "Could not save changes.");
    } finally { setBusy(false); }
  }
  function change(next: View) {
    setView(next); setTaskCategory(""); setLimit(50); setSource("All sources"); setFilter(filters[0]); setQuery("");
    if (next === "Upcoming") setDate(today);
  }
  function step(n: number) {
    const next = view === "Month" ? shiftMonth(date, n) : addDays(date, n * days.length);
    if (next >= "1901" && next < "2200" && (view !== "Upcoming" || next >= today)) setDate(next);
  }
  function dayButton(day: string, count: number) {
    return <button type="button" className={styles.dayNumber} aria-label={label(day, { dateStyle: "full" }) + (count ? ", " + count + (count === 1 ? " item" : " items") : "")}
      aria-pressed={date === day} aria-current={day === today ? "date" : undefined} onClick={() => setDate(day)}>
      {Number(day.slice(8))}
    </button>;
  }
  function moveTo(day: string) {
    if (!drag || drag.day === day) return;
    const draft = moveDraft(drag, day);
    if (draft) void save({ action: "update", id: drag.id, revision: drag.revision!, draft });
    setDrag(undefined);
  }
  function entryButton(e: Entry, compact = false) {
    const Icon = e.category === "Task" ? CheckSquare : icons[e.source];
    const title = [e.title, e.source, e.attribution, timeLabel(e, zone), e.status].join(" · ");
    return <div className={compact ? styles.chip : styles.row} key={keyOf(e)} data-source={e.source} data-status={e.status}
      draggable={canMove(e)} onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", "Calendar item");
        event.dataTransfer.effectAllowed = "move"; setDrag(e);
      }} onDragEnd={() => setDrag(undefined)}>
      {!compact && e.category === "Task" && <button type="button" role="checkbox" aria-checked={e.status === "Completed"}
        aria-label={`Complete ${e.title}`} className={styles.tick} disabled={busy}
        onClick={() => void save(taskProgress(e, e.status !== "Completed"))}>
        {e.status === "Completed" && <Check size={14} />}</button>}
      <button type="button" title={title} aria-label={title} onClick={() => show({ mode: "details", item: e })}>
        {compact ? <><Icon size={12} /><span>{e.status === "Overdue" && "Overdue · "}{e.title}</span></> : <>
          <span className={styles.meta}><Icon size={14} />{e.source} · {e.taskCategory ?? e.category}
            {e.repeat !== "NONE" && <Repeat2 size={14} />}
            {e.status !== "Open" && <strong>{e.status}</strong>}
            {e.priority === "High" && !finished(e) && <strong>High</strong>}</span>
          <span className={styles.name}>{e.title}</span>
          <span className={styles.timing}>{timeLabel(e, zone)}{e.source !== "Personal" && " · " + e.attribution}</span>
        </>}
      </button>
    </div>;
  }
  const monthTitle = label(date, { month: "long", year: "numeric" });
  const heading = view === "Month" ? monthTitle : view === "Day" ? label(date, { dateStyle: "full" })
    : shortDay(from) + " – " + label(to, { day: "numeric", month: "short", year: "numeric" });
  const agenda = entries.filter((e) => e.day || view === "Tasks" || view === "Agenda");
  const empty = <p className={styles.empty}>{restricted ? "No items match these filters." :
    view === "Tasks" ? "No tasks in this period." : "Nothing scheduled."}</p>;
  const taskButton = <Button variant="outline" onClick={() => show({ mode: "edit", task: true })}><ListChecks />New task</Button>;

  return <section className={styles.workspace} aria-label="Academic calendar and planner">
    <div className={styles.head}>
      <div><h1 className="dashboard-page-title">Calendar</h1>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock3 size={14} />{zone.replaceAll("_", " ")}</p>
      </div>
      <div className="flex flex-wrap gap-2">{taskButton}
        <Button onClick={() => show({ mode: "edit", task: false })}><Plus />New event</Button>
      </div>
    </div>
    <div className={styles.tools}>
      <nav className={styles.tabs} aria-label="Calendar views">
        {[...views, ...(viewer.role === "ADMINISTRATOR" ? ["Published" as const] : [])].map((v) =>
          <button type="button" key={v} aria-pressed={view === v} onClick={() => change(v)}>{v}</button>)}
      </nav>
      <div className={styles.filters}>
        <label><Search size={16} /><input aria-label="Search this period" type="search" placeholder="Search this period"
          value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        {view === "Tasks" ? <select aria-label="Task category" value={taskCategory} onChange={(e) => setTaskCategory(e.target.value)}>
          <option value="">All categories</option>{taskCategories.map((category) => <option key={category}>{category}</option>)}
        </select> : <select aria-label="Filter source" value={source} onChange={(e) => setSource(e.target.value)}>
          {["All sources", ...sources].map((v) => <option key={v}>{v}</option>)}
        </select>}
        <select aria-label="Filter items" value={filter} onChange={(e) => {
          const v = e.target.value;
          if (v === "Unscheduled") change("Tasks");
          setFilter(v);
        }}>
          {filters.filter((v) => view !== "Tasks" || !["Deadlines", "Events", "Tasks"].includes(v)).map((v) => <option key={v}>{v}</option>)}
        </select>
      </div>
    </div>
    <div className={styles.bar}>
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="outline" size="sm" onClick={() => setDate(today)}>Today</Button>
        <Button variant="ghost" size="icon" aria-label="Previous period" disabled={view === "Upcoming" && date <= today} onClick={() => step(-1)}><ChevronLeft /></Button>
        <Button variant="ghost" size="icon" aria-label="Next period" onClick={() => step(1)}><ChevronRight /></Button>
        <h2 className="text-lg font-semibold tracking-tight" aria-live="polite">{heading}</h2>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span role="status" className="text-xs text-muted-foreground">{feedback}</span>
        {restricted && <button className="text-sm text-primary underline" type="button" onClick={() => change(view)}>Clear filters</button>}
        <input className={styles.picker} aria-label="Go to date" type="date" value={date} min={view === "Upcoming" ? today : "1901-01-01"} max="2199-12-31"
          onChange={(e) => { if (e.target.validity.valid && e.target.value) setDate(e.target.value); }} />
      </div>
    </div>
    {problem && !panel && <p role="alert">{problem}</p>}
    {error ? <div role="alert" className={styles.empty}>{error.message} <Button variant="outline" onClick={() => void mutate()}>Retry</Button></div>
      : !data ? <CalendarSkeleton days={grid ? days.length : 0} />
      : grid ? <div className={styles.layout} data-week={view === "Week"}>
        <div>
          <div className={styles.grid}>
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className={styles.weekday}>{d}</div>)}
            {days.map((day) => {
              const rank = (e: Entry) => finished(e) ? 4 : e.source === "Academic" ? 0 :
                e.status === "Overdue" || e.priority === "High" ? 1 : e.category === "Deadline" ? 2 : 3;
              const items = entries.filter((e) => sameDay(e, day)).sort((a, b) => rank(a) - rank(b));
              const cap = view === "Week" ? 20 : 2;
              return <div key={day} data-selected={day === date} data-outside={view === "Month" && day.slice(0, 7) !== date.slice(0, 7)}
                className={styles.cell} onDragOver={(e) => { if (drag) e.preventDefault(); }}
                onDrop={(e) => { e.preventDefault(); moveTo(day); }}>
                {dayButton(day, items.length)}
                <div className={styles.cellEntries}>
                  {items.slice(0, cap).map((e) => entryButton(e, true))}
                  {items.length > cap && <button className={styles.more} onClick={() => setDate(day)}>+{items.length - cap} more</button>}
                </div>
                <div className={styles.dots} aria-hidden>{items.slice(0, 3).map((e) => <i key={keyOf(e)} data-source={e.source} data-status={e.status} />)}</div>
              </div>;
            })}
          </div>
          <div className={styles.legend}>
            {["Academic", "Faculty", "Personal", "Group", "Shared", "Programme"].map((name) =>
              <span key={name}><i data-source={name} />{name}</span>)}
          </div>
        </div>
        <aside className={styles.focus}>
          <div className={styles.focusHead}>
            <span>{date === today ? "Today" : label(date, { weekday: "long" })}</span>
            <h2>{label(date, { day: "numeric", month: "long" })}</h2>
            <CalendarDays size={38} aria-hidden />
          </div>
          <div className={styles.group} aria-live="polite">
            <div className={styles.subhead}>Schedule <span>{selected.length}</span></div>
            {selected.length ? selected.map((e) => entryButton(e)) : empty}
            <div className={styles.subhead}>Unscheduled tasks <span>{inbox.length}</span></div>
            {inbox.slice(0, 3).map((e) => entryButton(e))}
            <button className={styles.textButton} onClick={() => change("Tasks")}>View all tasks <ChevronRight size={15} /></button>
          </div>
        </aside>
      </div> : <div className={styles.agenda}>
        {view === "Published" && <p className="text-sm text-muted-foreground">Official events you published, including those outside your own audience.</p>}
        {!agenda.length && empty}
        {agenda.slice(0, limit).map((item, index) => <div key={keyOf(item)}>
          {agenda[index - 1]?.day !== item.day && <h3>{item.day ? label(item.day) : "Unscheduled"}</h3>}
          {entryButton(item)}
        </div>)}
        {agenda.length > limit && <Button variant="outline" onClick={() => setLimit(limit + 50)}>Show more</Button>}
      </div>}
    <Dialog open={!!panel} onOpenChange={(open) => { if (!busy && !open) show(); }}>
      {panel && <DialogContent className="max-w-xl" onCloseAutoFocus={(e) => { e.preventDefault(); returnFocus.current?.focus(); }}>
        {problem && <p role="alert" className="sticky top-0 z-10 bg-destructive p-2 text-sm text-destructive-foreground">{problem}</p>}
        {panel.mode === "details" ? <Details item={panel.item} zone={zone} now={now} busy={busy} save={save}
          edit={() => show({ mode: "edit", task: panel.item.category === "Task", item: panel.item })} />
          : <Editor viewer={viewer} groups={data?.groups ?? []} zone={zone} day={date} item={panel.item}
            task={panel.task} close={() => show()} busy={busy} save={save} />}
      </DialogContent>}
    </Dialog>
  </section>;
}
