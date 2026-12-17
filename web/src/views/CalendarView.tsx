import { addDays, addMonths, eachDayOfInterval, endOfMonth, format, isSameDay, isSameMonth, startOfDay, startOfMonth, subMonths } from "date-fns";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { CalendarSubscriptions } from "../components/CalendarSubscriptions";
import { EventCard } from "../components/EventCard";
import { TaskDetail } from "../components/TaskDetail";
import { dayStamp, formatWhen, parseStamp } from "../format";
import { useStore } from "../store";
import type { CalendarEvent, Group, SubscribedCalendar, Task, TaskPage } from "../types";

const HOUR = 48;

/** TickDone, like TickTick, treats Monday as the first day of the week. */
function mondayOf(date: Date): Date {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  const day = next.getDay();
  next.setDate(next.getDate() - ((day + 6) % 7));
  return next;
}

function sundayOf(date: Date): Date {
  const next = mondayOf(date);
  next.setDate(next.getDate() + 6);
  return next;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function overlaps(task: { startAt: string | null; endAt: string | null; allDay: boolean }, day: Date): boolean {
  if (!task.startAt) return false;
  const start = parseStamp(task.startAt);
  const end = parseStamp(task.endAt || task.startAt);
  const dayStart = new Date(day);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = addDays(dayStart, 1);
  if (task.allDay) end.setHours(23, 59, 59, 999);
  return start < dayEnd && end >= dayStart;
}

/** Vertical box of a timed item inside one day column, clipped to the day. */
function blockPosition(item: { startAt: string | null; endAt: string | null }, day: Date): { top: number; height: number } | null {
  if (!item.startAt) return null;
  const start = parseStamp(item.startAt);
  const end = parseStamp(item.endAt || item.startAt);
  const dayStart = new Date(day);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = addDays(dayStart, 1);
  const visStart = start < dayStart ? dayStart : start;
  const visEnd = end > dayEnd ? dayEnd : end;
  return {
    top: (visStart.getHours() + visStart.getMinutes() / 60) * HOUR,
    height: Math.max(22, ((visEnd.getTime() - visStart.getTime()) / 3600000) * HOUR),
  };
}

/** Feed colours arrive as #rrggbb; the last byte keeps the block readable. */
function tint(color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}33` : color;
}

type CalendarView = "day" | "week" | "month";

export function CalendarView() {
  const { lists, tags, reload } = useStore();
  const [view, setView] = useState<CalendarView>("week");
  const [anchor, setAnchor] = useState(() => new Date());
  const [tasks, setTasks] = useState<Task[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [newDay, setNewDay] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [open, setOpen] = useState<{ task: Task; rect: DOMRect } | null>(null);
  const [calendars, setCalendars] = useState<SubscribedCalendar[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [manage, setManage] = useState(false);
  const [external, setExternal] = useState<{ event: CalendarEvent; rect: DOMRect } | null>(null);
  const [calVersion, setCalVersion] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const allRef = useRef<HTMLDivElement>(null);

  const month = startOfMonth(anchor);
  const gridStart = mondayOf(month);
  const gridEnd = sundayOf(endOfMonth(month));
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(mondayOf(anchor), index));
  const monthDays = eachDayOfInterval({ start: gridStart, end: gridEnd });
  const weeks: Date[][] = [];
  for (let index = 0; index < monthDays.length; index += 7) weeks.push(monthDays.slice(index, index + 7));
  const days = view === "day" ? [startOfDay(anchor)] : weekDays;
  const columns = days.length;
  const from = dayStamp(view === "day" ? days[0] : view === "week" ? weekDays[0] : gridStart);
  const to = dayStamp(view === "day" ? days[0] : view === "week" ? weekDays[6] : gridEnd);

  async function refresh() {
    const page = await api<TaskPage>(`/api/tasks?view=range&from=${from}&to=${to}`);
    setTasks(page.tasks.filter((task) => !task.deletedAt));
    const agenda = await api<TaskPage>("/api/tasks?view=all");
    setGroups(agenda.groups);
    setOpen((current) => {
      if (!current) return null;
      const pool = [...page.tasks, ...agenda.groups.flatMap((group) => group.tasks)];
      const fresh =
        pool.find((task) => task.id === current.task.id) ??
        pool.flatMap((task) => task.subtasks ?? []).find((task) => task.id === current.task.id);
      return fresh ? { ...current, task: fresh } : current;
    });
  }

  useEffect(() => {
    void refresh();
    if (scrollRef.current) scrollRef.current.scrollTop = 7 * HOUR;
  }, [from, to, view]);

  async function loadCalendars() {
    const page = await api<{ calendars: SubscribedCalendar[] }>("/api/calendars");
    setCalendars(page.calendars);
  }

  useEffect(() => {
    void loadCalendars().catch(() => setCalendars([]));
  }, []);

  // The API expands recurrences server-side, so the view only asks for its range.
  useEffect(() => {
    let live = true;
    api<{ events: CalendarEvent[] }>(`/api/calendars/events?from=${from}&to=${to}`)
      .then((page) => {
        if (live) setEvents(page.events);
      })
      .catch(() => {
        if (live) setEvents([]);
      });
    return () => {
      live = false;
    };
  }, [from, to, calVersion]);

  useEffect(() => {
    if (open) setExternal(null);
  }, [open]);

  useEffect(() => {
    if (external) setOpen(null);
  }, [external]);

  async function refreshSources() {
    await loadCalendars();
    setCalVersion((value) => value + 1);
  }

  async function toggleSource(calendar: SubscribedCalendar) {
    await api(`/api/calendars/${calendar.id}`, {
      method: "PATCH",
      body: JSON.stringify({ visible: !calendar.visible }),
    });
    await refreshSources();
  }

  async function commit(task: Task, startAt: string, endAt: string, allDay: boolean) {
    await api(`/api/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ startAt, endAt, allDay }) });
    await refresh();
    await reload();
  }

  async function patch(task: Task, body: Record<string, unknown>) {
    const updated = await api<Task>(`/api/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify(body) });
    setOpen((current) => (current && current.task.id === task.id ? { ...current, task: updated } : current));
    await refresh();
    await reload();
  }

  async function toggle(task: Task) {
    const updated = stripNext(
      await api<Task & { next?: Task | null }>(`/api/tasks/${task.id}/complete`, {
        method: "POST",
        body: JSON.stringify({ completed: !task.completedAt }),
      }),
    );
    setOpen((current) => (current && current.task.id === task.id ? { ...current, task: updated } : current));
    await refresh();
    await reload();
  }

  async function remove(task: Task) {
    await api(`/api/tasks/${task.id}`, { method: "DELETE" });
    setOpen((current) => (current && current.task.id === task.id ? null : current));
    await refresh();
    await reload();
  }

  async function addSubtask(parent: Task, titleText: string) {
    await api("/api/tasks", { method: "POST", body: JSON.stringify({ title: titleText, parentId: parent.id }) });
    await refresh();
    await reload();
  }

  async function createDayTask(day: Date, title: string) {
    const stamp = dayStamp(day);
    await api(`/api/tasks`, {
      method: "POST",
      body: JSON.stringify({ title, startAt: stamp, endAt: stamp, allDay: true }),
    });
    setNewDay(null);
    setNewTitle("");
    await refresh();
    await reload();
  }

  function beginDrag(event: React.PointerEvent<HTMLElement>, task: Task) {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const originX = event.clientX;
    const originY = event.clientY;
    const blockTop = event.currentTarget.getBoundingClientRect().top;
    const grab = event.clientY - blockTop;
    const start = task.startAt ? parseStamp(task.startAt) : new Date();
    const end = task.endAt ? parseStamp(task.endAt) : new Date(start.getTime() + 60 * 60000);
    const duration = task.allDay ? 60 : Math.max(15, Math.round((end.getTime() - start.getTime()) / 60000));
    let moved = false;
    let next: { startAt: string; endAt: string; allDay: boolean } | null = null;

    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - originX) + Math.abs(ev.clientY - originY) < 5) return;
      moved = true;
      const grid = gridRef.current;
      const all = allRef.current;
      if (!grid || !all) return;
      const allRect = all.getBoundingClientRect();
      if (ev.clientY >= allRect.top && ev.clientY <= allRect.bottom) {
        const colWidth = (allRect.width - 56) / columns;
        const col = clamp(Math.floor((ev.clientX - allRect.left - 56) / colWidth), 0, columns - 1);
        const day = dayStamp(days[col]);
        next = { startAt: day, endAt: day, allDay: true };
        return;
      }
      const gridRect = grid.getBoundingClientRect();
      const colWidth = (gridRect.width - 56) / columns;
      const col = clamp(Math.floor((ev.clientX - gridRect.left - 56) / colWidth), 0, columns - 1);
      const minutes = clamp(Math.round(((ev.clientY - gridRect.top - grab) / HOUR) * 4) * 15, 0, 24 * 60 - 15);
      const startAt = new Date(days[col]);
      startAt.setHours(0, minutes, 0, 0);
      const endAt = new Date(startAt.getTime() + duration * 60000);
      const stamp = (value: Date) =>
        `${dayStamp(value)}T${String(value.getHours()).padStart(2, "0")}:${String(value.getMinutes()).padStart(2, "0")}`;
      next = { startAt: stamp(startAt), endAt: stamp(endAt), allDay: false };
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (moved && next) void commit(task, next.startAt, next.endAt, next.allDay);
      else if (!moved) setOpen({ task, rect });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const todayKey = dayStamp(new Date());
  const now = new Date();

  const prev = () =>
    setAnchor(view === "day" ? addDays(anchor, -1) : view === "week" ? addDays(anchor, -7) : startOfMonth(subMonths(month, 1)));
  const next = () =>
    setAnchor(view === "day" ? addDays(anchor, 1) : view === "week" ? addDays(anchor, 7) : startOfMonth(addMonths(month, 1)));
  const today = () => setAnchor(view === "week" ? mondayOf(new Date()) : new Date());

  const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  return (
    <div className="calendar">
      <header className="view-head">
        <h1>{view === "day" ? format(anchor, "EEEE, MMM d, yyyy") : format(anchor, "MMMM yyyy")}</h1>
        <div className="seg">
          <button
            type="button"
            onClick={prev}
            aria-label={view === "day" ? "Previous day" : view === "week" ? "Previous week" : "Previous month"}
          >
            ‹
          </button>
          <button type="button" onClick={today}>
            Today
          </button>
          <button
            type="button"
            onClick={next}
            aria-label={view === "day" ? "Next day" : view === "week" ? "Next week" : "Next month"}
          >
            ›
          </button>
          <div className="view-toggle">
            {(["day", "week", "month"] as CalendarView[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={view === mode ? "on" : ""}
                onClick={() => setView(mode)}
                aria-pressed={view === mode}
              >
                {mode === "day" ? "Day" : mode === "week" ? "Week" : "Month"}
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className="cal-layout">
        <div className="cal-main">
          {view !== "month" ? (
            <>
              <div className="cal-head" style={{ gridTemplateColumns: `56px repeat(${columns}, 1fr)` }}>
                <div className="gutter" />
                {days.map((day) => (
                  <div key={dayStamp(day)} className={dayStamp(day) === todayKey ? "today" : ""}>
                    <small>{format(day, "EEE")}</small>
                    <strong>{format(day, "d")}</strong>
                  </div>
                ))}
              </div>
              <div className="cal-allday" ref={allRef} style={{ gridTemplateColumns: `56px repeat(${columns}, 1fr)` }}>
                <div className="gutter" />
                {days.map((day) => (
                  <div key={dayStamp(day)} className="allday-col">
                    {tasks
                      .filter((task) => task.allDay && overlaps(task, day))
                      .map((task) => (
                        <button
                          key={task.id}
                          type="button"
                          className={`allday-chip${task.completedAt ? " is-done" : ""}`}
                          style={{ borderColor: task.listColor }}
                          onPointerDown={(event) => beginDrag(event, task)}
                          onClick={(event) => {
                            if (event.detail === 0) setOpen({ task, rect: event.currentTarget.getBoundingClientRect() });
                          }}
                        >
                          {task.title}
                        </button>
                      ))}
                    {events
                      .filter((event) => event.allDay && overlaps(event, day))
                      .map((event) => (
                        <button
                          key={event.id}
                          type="button"
                          className="allday-chip is-external"
                          style={{ borderColor: event.color, background: tint(event.color) }}
                          title={`${event.title} · ${event.calendarName}`}
                          onClick={(click) => setExternal({ event, rect: click.currentTarget.getBoundingClientRect() })}
                        >
                          {event.title}
                        </button>
                      ))}
                  </div>
                ))}
              </div>
              <div className="cal-scroll" ref={scrollRef}>
                <div
                  className="cal-grid"
                  ref={gridRef}
                  style={{ height: 24 * HOUR, gridTemplateColumns: `56px repeat(${columns}, 1fr)` }}
                >
                  <div className="hours">
                    {Array.from({ length: 24 }, (_, hour) => (
                      <div key={hour} style={{ height: HOUR }}>
                        {format(new Date(2026, 0, 1, hour), "h a")}
                      </div>
                    ))}
                  </div>
                  {days.map((day) => (
                    <div key={dayStamp(day)} className="cal-col">
                      {tasks
                        .filter((task) => !task.allDay && task.startAt && overlaps(task, day))
                        .map((task) => {
                          const box = blockPosition(task, day);
                          if (!box) return null;
                          return (
                            <button
                              key={task.id}
                              type="button"
                              className={`cal-event${task.completedAt ? " is-done" : ""}`}
                              style={{ top: box.top, height: box.height, borderColor: task.listColor }}
                              onPointerDown={(event) => beginDrag(event, task)}
                              onClick={(event) => {
                                if (event.detail === 0) setOpen({ task, rect: event.currentTarget.getBoundingClientRect() });
                              }}
                            >
                              <strong>{task.title}</strong>
                              <small>{formatWhen(task)}</small>
                            </button>
                          );
                        })}
                      {events
                        .filter((event) => !event.allDay && overlaps(event, day))
                        .map((event) => {
                          const box = blockPosition(event, day);
                          if (!box) return null;
                          return (
                            <button
                              key={event.id}
                              type="button"
                              className="cal-event is-external"
                              style={{ top: box.top, height: box.height, borderColor: event.color, background: tint(event.color) }}
                              title={`${event.title} · ${event.calendarName}`}
                              onClick={(click) => setExternal({ event, rect: click.currentTarget.getBoundingClientRect() })}
                            >
                              <strong>{event.title}</strong>
                              <small>{event.calendarName}</small>
                            </button>
                          );
                        })}
                      {dayStamp(day) === todayKey && (
                        <div className="now-line" style={{ top: (now.getHours() + now.getMinutes() / 60) * HOUR }} />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="cal-month">
              <div className="cal-month-head">
                <div className="gutter" />
                {weekdayLabels.map((label) => (
                  <div key={label} className="cal-weekday">
                    {label}
                  </div>
                ))}
              </div>
              <div className="cal-month-body">
                {weeks.map((week) => (
                  <div className="cal-month-week" key={dayStamp(week[0])}>
                    <div className="gutter" />
                    {week.map((day) => {
                      const stamp = dayStamp(day);
                      const inMonth = isSameMonth(day, month);
                      const isToday = isSameDay(day, new Date());
                      const dayTasks = tasks.filter((task) => overlaps(task, day));
                      const dayEvents = events.filter((event) => overlaps(event, day));
                      const showing = dayTasks.slice(0, 3);
                      const more = dayTasks.length - 3;
                      const editing = newDay === stamp;
                      return (
                        <div
                          key={stamp}
                          className={`cal-day${!inMonth ? " outside" : ""}${isToday ? " today" : ""}${editing ? " editing" : ""}`}
                          onClick={() => {
                            if (!inMonth) {
                              setAnchor(day);
                              setView("month");
                            } else if (!editing) {
                              setNewDay(stamp);
                              setNewTitle("");
                            }
                          }}
                        >
                          <span className="cal-day-num">{day.getDate()}</span>
                          {editing ? (
                            <form
                              className="cal-day-form"
                              onSubmit={(event) => {
                                event.preventDefault();
                                const title = newTitle.trim();
                                if (title) void createDayTask(day, title);
                              }}
                              onKeyDown={(event) => {
                                if (event.key === "Escape") setNewDay(null);
                              }}
                            >
                              <input
                                value={newTitle}
                                onChange={(event) => setNewTitle(event.target.value)}
                                autoFocus
                                placeholder="Task…"
                              />
                            </form>
                          ) : (
                            <>
                              {dayEvents.length > 0 && (
                                <div className="cal-day-ext">
                                  {dayEvents.slice(0, 2).map((event) => (
                                    <button
                                      key={event.id}
                                      type="button"
                                      className="cal-day-ext-bar"
                                      style={{ borderColor: event.color, background: tint(event.color) }}
                                      title={`${event.title} · ${event.calendarName}`}
                                      onClick={(click) => {
                                        click.stopPropagation();
                                        setExternal({ event, rect: click.currentTarget.getBoundingClientRect() });
                                      }}
                                    >
                                      {event.title}
                                    </button>
                                  ))}
                                </div>
                              )}
                              <div className="cal-day-dots">
                                {showing.map((task) => (
                                  <button
                                    key={task.id}
                                    type="button"
                                    className="cal-day-dot"
                                    style={{ backgroundColor: task.listColor }}
                                    title={task.title}
                                    aria-label={task.title}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      setOpen({ task, rect: event.currentTarget.getBoundingClientRect() });
                                    }}
                                  />
                                ))}
                                {more > 0 && <span className="cal-day-more">+{more}</span>}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <aside className="agenda">
          <div className="cal-sources">
            <header>
              <h2>Calendars</h2>
              <button type="button" className="text-btn" onClick={() => setManage(true)}>
                + Add
              </button>
            </header>
            {calendars.map((calendar) => (
              <label key={calendar.id} className={`cal-source${calendar.visible ? "" : " off"}`}>
                <input
                  type="checkbox"
                  checked={calendar.visible}
                  onChange={() => void toggleSource(calendar)}
                  aria-label={`Show ${calendar.name}`}
                />
                <i style={{ background: calendar.color }} />
                <span className="grow">{calendar.name}</span>
                {calendar.fetchError && (
                  <span className="cal-source-warn" title={calendar.fetchError}>
                    !
                  </span>
                )}
              </label>
            ))}
            {calendars.length === 0 && <p className="hint">Add a Google Calendar iCal address to see its events here.</p>}
          </div>
          <h2>Tasks</h2>
          {groups.map((group) => (
            <section key={group.key}>
              <h3>
                {group.title} <span>{group.tasks.length}</span>
              </h3>
              {group.tasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  className="agenda-row"
                  onClick={(event) => setOpen({ task, rect: event.currentTarget.getBoundingClientRect() })}
                >
                  <i style={{ background: task.listColor }} />
                  <span className="agenda-copy">
                    <strong>{task.title}</strong>
                    <small>
                      {task.listName} {formatWhen(task)}
                    </small>
                  </span>
                </button>
              ))}
            </section>
          ))}
        </aside>
      </div>
      {open && (
        <TaskDetail
          task={open.task}
          anchor={open.rect}
          lists={lists}
          tags={tags}
          onClose={() => setOpen(null)}
          onPatch={(body) => patch(open.task, body)}
          onToggle={() => toggle(open.task)}
          onDelete={() => remove(open.task)}
          onAddSubtask={(titleText) => addSubtask(open.task, titleText)}
          onToggleSubtask={(sub) => toggle(sub)}
          onDeleteSubtask={(sub) => remove(sub)}
          onReorderSubtasks={async (ids) => {
            await api("/api/tasks/reorder", { method: "POST", body: JSON.stringify({ ids }) });
            await refresh();
          }}
          onAddReminder={async (spec) => {
            await api(`/api/tasks/${open.task.id}/reminders`, { method: "POST", body: JSON.stringify(spec) });
            await refresh();
            await reload();
          }}
          onDeleteReminder={async (reminderId) => {
            await api(`/api/tasks/${open.task.id}/reminders/${reminderId}`, { method: "DELETE" });
            await refresh();
            await reload();
          }}
        />
      )}
      {external && <EventCard event={external.event} anchor={external.rect} onClose={() => setExternal(null)} />}
      {manage && (
        <CalendarSubscriptions calendars={calendars} onClose={() => setManage(false)} onChanged={refreshSources} />
      )}
    </div>
  );
}

function stripNext(task: Task & { next?: Task | null }): Task {
  const { next: _next, ...rest } = task;
  return rest;
}
