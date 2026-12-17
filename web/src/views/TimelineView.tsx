import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  format,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { Check } from "../components/Check";
import { TaskDetail } from "../components/TaskDetail";
import { dayStamp, formatWhen, parseStamp, timeStamp } from "../format";
import { useStore } from "../store";
import type { Task, TaskPage } from "../types";

/**
 * TickTick's Timeline view: one horizontal band per task, grouped by list.
 * A band's left edge is the start date, its length the duration, and dragging
 * the body or the edges edits the task. Undated tasks wait in the right panel.
 */

type Zoom = "week" | "month";
type DragMode = "move" | "start" | "end";
type DragState = { id: string; mode: DragMode; delta: number };
type Group = { id: string; name: string; emoji: string; color: string; tasks: Task[] };
type Draft = { listId: string; day: string; x: number; y: number };

const ZOOMS: { key: Zoom; label: string }[] = [
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
];

/** Left gutter that holds the rotated list names; keep in sync with --tl-gutter. */
const GUTTER = 40;

/** One window at a time: Monday–Sunday, or the 1st through the last of the month. */
function windowFor(anchor: Date, zoom: Zoom): Date[] {
  if (zoom === "month") return eachDayOfInterval({ start: startOfMonth(anchor), end: endOfMonth(anchor) });
  const monday = startOfWeek(startOfDay(anchor), { weekStartsOn: 1 });
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

function tint(color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}3d` : "#39415c";
}

/** A task's painted span: whole days, inclusive, fall back on whichever date exists. */
function taskSpan(task: Task): { start: Date; end: Date } {
  const start = task.startAt ? startOfDay(parseStamp(task.startAt)) : null;
  const end = task.endAt ? startOfDay(parseStamp(task.endAt)) : null;
  const first = start ?? end ?? startOfDay(new Date());
  const last = end && end >= first ? end : first;
  return { start: first, end: last };
}

function previewSpan(task: Task, mode: DragMode, delta: number): { start: Date; end: Date } {
  const span = taskSpan(task);
  if (mode === "move") return { start: addDays(span.start, delta), end: addDays(span.end, delta) };
  const length = differenceInCalendarDays(span.end, span.start);
  if (mode === "start") return { start: addDays(span.start, Math.min(delta, length)), end: span.end };
  return { start: span.start, end: addDays(span.end, Math.max(delta, -length)) };
}

/** Keep the clock of a timed task; all-day tasks stay on YYYY-MM-DD. */
function stampOn(task: Task, stamp: string | null, day: Date): string {
  if (!task.allDay && stamp?.includes("T")) {
    const clock = parseStamp(stamp);
    const next = new Date(day);
    next.setHours(clock.getHours(), clock.getMinutes(), 0, 0);
    return timeStamp(next);
  }
  return dayStamp(day);
}

function sortTasks(a: Task, b: Task): number {
  const left = a.startAt || a.endAt || "";
  const right = b.startAt || b.endAt || "";
  return left.localeCompare(right) || a.title.localeCompare(b.title);
}

export function TimelineView() {
  const { lists, tags, reload } = useStore();
  const [zoom, setZoom] = useState<Zoom>("week");
  const [anchor, setAnchor] = useState(() => new Date());
  const [listFilter, setListFilter] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [undated, setUndated] = useState<Task[]>([]);
  const [version, setVersion] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [open, setOpen] = useState<{ task: Task; rect: DOMRect } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  const listId = listFilter || null;
  const taskLists = useMemo(() => lists.filter((list) => list.type === "task"), [lists]);
  const days = useMemo(() => windowFor(anchor, zoom), [anchor, zoom]);
  const winStart = days[0];
  const winEnd = days[days.length - 1];
  const from = dayStamp(winStart);
  const to = dayStamp(winEnd);
  const todayIndex = differenceInCalendarDays(startOfDay(new Date()), winStart);
  const dayWidth = viewportWidth > 0 ? (viewportWidth - GUTTER) / days.length : 40;

  const measureText = useMemo(() => {
    const ctx = document.createElement("canvas").getContext("2d");
    if (ctx) ctx.font = "600 12.5px 'Segoe UI', system-ui, sans-serif";
    return (text: string) => (ctx ? ctx.measureText(text).width : text.length * 7);
  }, []);

  // The week or month fills the pane, so the grid never scrolls sideways; the
  // day width is the measured pane divided by the number of days on screen.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (width > 0) setViewportWidth(width);
    });
    observer.observe(el);
    setViewportWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);

  const groups = useMemo(() => {
    const byList = new Map<string, Task[]>();
    for (const task of tasks) {
      if (listId && task.listId !== listId) continue;
      const bucket = byList.get(task.listId);
      if (bucket) bucket.push(task);
      else byList.set(task.listId, [task]);
    }
    const scoped = listId ? taskLists.filter((list) => list.id === listId) : taskLists;
    const ordered: Group[] = scoped
      .map((list) => ({
        id: list.id,
        name: list.name,
        emoji: list.emoji,
        color: list.color,
        tasks: (byList.get(list.id) ?? []).sort(sortTasks),
      }))
      .filter((group) => group.tasks.length > 0);
    const known = new Set(ordered.map((group) => group.id));
    for (const [id, items] of byList) {
      if (known.has(id)) continue;
      const sample = items[0];
      ordered.push({ id, name: sample.listName, emoji: sample.listEmoji, color: sample.listColor, tasks: items.sort(sortTasks) });
    }
    return ordered;
  }, [tasks, taskLists, listId]);

  useEffect(() => {
    let live = true;
    const params = new URLSearchParams({ view: "range", from, to });
    if (listId) params.set("listId", listId);
    api<TaskPage>(`/api/tasks?${params}`)
      .then((page) => {
        if (!live) return;
        setTasks(page.tasks.filter((task) => !task.deletedAt && Boolean(task.startAt || task.endAt)));
        setOpen((current) => {
          if (!current) return current;
          const pool = [...page.tasks, ...page.tasks.flatMap((task) => task.subtasks ?? [])];
          const fresh = pool.find((task) => task.id === current.task.id);
          return fresh ? { ...current, task: fresh } : current;
        });
        setError(null);
      })
      .catch((err: Error) => {
        if (live) setError(err.message);
      });
    return () => {
      live = false;
    };
  }, [from, to, listId, version]);

  useEffect(() => {
    let live = true;
    const path = listId ? `/api/tasks?view=list&listId=${encodeURIComponent(listId)}` : "/api/tasks?view=all";
    api<TaskPage>(path)
      .then((page) => {
        if (!live) return;
        const pool = page.groups.flatMap((group) => group.tasks);
        setUndated(pool.filter((task) => task.bucket === "nodate" && !task.completedAt));
      })
      .catch(() => {
        if (live) setUndated([]);
      });
    return () => {
      live = false;
    };
  }, [listId, version]);

  async function refresh() {
    setVersion((value) => value + 1);
    await reload();
  }

  async function patchTask(task: Task, body: Record<string, unknown>) {
    const updated = await api<Task>(`/api/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify(body) });
    setOpen((current) => (current && current.task.id === task.id ? { ...current, task: updated } : current));
    await refresh();
  }

  async function toggle(task: Task) {
    await api(`/api/tasks/${task.id}/complete`, {
      method: "POST",
      body: JSON.stringify({ completed: !task.completedAt }),
    });
    await refresh();
  }

  async function remove(task: Task) {
    await api(`/api/tasks/${task.id}`, { method: "DELETE" });
    setOpen((current) => (current && current.task.id === task.id ? null : current));
    await refresh();
  }

  async function addSubtask(parent: Task, title: string) {
    await api("/api/tasks", { method: "POST", body: JSON.stringify({ title, parentId: parent.id }) });
    await refresh();
  }

  async function saveSpan(task: Task, span: { start: Date; end: Date }) {
    const startAt = stampOn(task, task.startAt, span.start);
    let endAt = stampOn(task, task.endAt ?? task.startAt, span.end);
    // A timed task keeps its clock, so shrinking an overnight task onto a single
    // day would otherwise store an end before its start.
    if (!task.allDay && task.startAt?.includes("T") && task.endAt?.includes("T") && endAt <= startAt) {
      endAt = stampOn(task, task.endAt, addDays(span.end, 1));
    }
    try {
      const updated = await api<Task>(`/api/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ startAt, endAt, allDay: task.allDay || !startAt.includes("T") }),
      });
      setTasks((current) => current.map((item) => (item.id === task.id ? updated : item)));
      setOpen((current) => (current && current.task.id === task.id ? { ...current, task: updated } : current));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move the task");
    }
  }

  function boxFor(task: Task): { left: number; width: number; clipStart: boolean; clipEnd: boolean } | null {
    const span = drag && drag.id === task.id ? previewSpan(task, drag.mode, drag.delta) : taskSpan(task);
    const first = differenceInCalendarDays(span.start, winStart);
    const last = differenceInCalendarDays(span.end, winStart);
    if (last < 0 || first > days.length - 1) return null;
    const fromIndex = Math.max(0, first);
    const toIndex = Math.min(days.length - 1, last);
    return {
      left: fromIndex * dayWidth + 2,
      width: Math.max(4, (toIndex - fromIndex + 1) * dayWidth - 4),
      clipStart: first < 0,
      clipEnd: last > days.length - 1,
    };
  }

  function beginDrag(event: React.PointerEvent<HTMLElement>, task: Task, mode: DragMode) {
    if (event.button !== 0) return;
    event.preventDefault();
    const originX = event.clientX;
    const bar = (event.currentTarget as HTMLElement).closest(".tl-bar");
    const rect = (bar ?? event.currentTarget).getBoundingClientRect();
    let moved = false;
    let delta = 0;

    const onMove = (move: PointerEvent) => {
      if (!moved && Math.abs(move.clientX - originX) < 4) return;
      moved = true;
      delta = Math.round((move.clientX - originX) / dayWidth);
      setDrag({ id: task.id, mode, delta });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setDrag(null);
      if (!moved) {
        setOpen({ task, rect });
        return;
      }
      if (delta !== 0) void saveSpan(task, previewSpan(task, mode, delta));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function dayIndexAt(clientX: number): number {
    const el = canvasRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(days.length - 1, Math.floor((clientX - rect.left - GUTTER) / dayWidth)));
  }

  function openDraft(event: React.MouseEvent<HTMLDivElement>, targetList: string) {
    const index = dayIndexAt(event.clientX);
    setDraft({
      listId: targetList,
      day: dayStamp(days[index]),
      x: Math.max(12, Math.min(event.clientX, window.innerWidth - 280)),
      y: Math.max(12, Math.min(event.clientY, window.innerHeight - 130)),
    });
    setDraftTitle("");
  }

  async function createDraft(event: React.FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const title = draftTitle.trim();
    if (!title) return;
    const target = draft;
    setDraft(null);
    setDraftTitle("");
    try {
      await api("/api/tasks", {
        method: "POST",
        body: JSON.stringify({ title, listId: target.listId, startAt: target.day, endAt: target.day, allDay: true }),
      });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the task");
    }
  }

  function dropTask(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const id = event.dataTransfer.getData("text/plain");
    const index = dayIndexAt(event.clientX);
    setDropIndex(null);
    const task = undated.find((item) => item.id === id);
    if (!task) return;
    const day = dayStamp(days[index]);
    void api(`/api/tasks/${task.id}`, {
      method: "PATCH",
      body: JSON.stringify({ startAt: day, endAt: day, allDay: true }),
    })
      .then(refresh)
      .catch((err: Error) => setError(err.message));
  }

  function shiftWindow(direction: 1 | -1) {
    setAnchor(zoom === "month" ? addMonths(anchor, direction) : addDays(anchor, direction * 7));
  }

  function goToday() {
    setAnchor(new Date());
  }

  function cellClass(day: Date, index: number, prefix: string): string {
    const classes = [prefix];
    const weekday = day.getDay();
    if (weekday === 0 || weekday === 6) classes.push("is-weekend");
    if (day.getDate() === 1) classes.push("is-month");
    if (weekday === 1) classes.push("is-week");
    if (index === todayIndex) classes.push("is-today");
    return classes.join(" ");
  }

  const draftList = draft ? taskLists.find((list) => list.id === draft.listId) : undefined;
  const rangeLabel = zoom === "month" ? format(winStart, "MMMM yyyy") : `${format(winStart, "MMM d")} – ${format(winEnd, "MMM d, yyyy")}`;

  return (
    <div className="tl-page">
      <header className="view-head tl-head">
        <div className="tl-title">
          <h1>Timeline</h1>
          <small>{rangeLabel}</small>
        </div>
        <div className="seg tl-controls">
          <select className="tl-filter" value={listFilter} onChange={(event) => setListFilter(event.target.value)} aria-label="Filter by list">
            <option value="">All lists</option>
            {taskLists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.emoji} {list.name}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => shiftWindow(-1)} aria-label="Previous range">
            ‹
          </button>
          <button type="button" onClick={goToday}>
            Today
          </button>
          <button type="button" onClick={() => shiftWindow(1)} aria-label="Next range">
            ›
          </button>
          <div className="view-toggle">
            {ZOOMS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={zoom === item.key ? "on" : ""}
                aria-pressed={zoom === item.key}
                onClick={() => setZoom(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </header>
      {error && <p className="error">{error}</p>}
      <div className="tl-body">
        <div className="tl-scroll" ref={scrollRef}>
          <div className="tl-canvas" ref={canvasRef} style={{ width: GUTTER + days.length * dayWidth }}>
            <div className="tl-header">
              <div className="tl-days">
                <div className="tl-gutter" aria-hidden="true" />
                {days.map((day, index) => (
                  <div key={dayStamp(day)} className={cellClass(day, index, "tl-day")} style={{ width: dayWidth }}>
                    <span>{format(day, zoom === "week" ? "EEE" : "EEEEEE")}</span>
                    <strong>{format(day, "d")}</strong>
                  </div>
                ))}
              </div>
            </div>
            <div
              className="tl-groups"
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDropIndex(dayIndexAt(event.clientX));
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropIndex(null);
              }}
              onDrop={dropTask}
            >
              <div className="tl-grid" aria-hidden="true">
                {days.map((day, index) => (
                  <div key={dayStamp(day)} className={cellClass(day, index, "tl-grid-day")} style={{ left: index * dayWidth, width: dayWidth }} />
                ))}
              </div>
              {todayIndex >= 0 && todayIndex < days.length && (
                <div className="tl-today-line" style={{ left: GUTTER + todayIndex * dayWidth + dayWidth / 2 }} />
              )}
              {dropIndex !== null && <div className="tl-drop" style={{ left: GUTTER + dropIndex * dayWidth }} />}
              {groups.map((group) => {
                const label = `${group.emoji ? `${group.emoji} ` : ""}${group.name} · ${group.tasks.length}`;
                return (
                  <section
                    key={group.id}
                    className="tl-group"
                    style={{ minHeight: Math.min(220, Math.max(84, measureText(label) + 26)) }}
                  >
                    <div className="tl-group-label" style={{ borderLeftColor: group.color }} title={label}>
                      <span>{label}</span>
                    </div>
                    <div className="tl-group-rows">
                      {group.tasks.map((task) => {
                        const box = boxFor(task);
                        if (!box) return null;
                        const moving = drag?.id === task.id;
                        return (
                          <div key={task.id} className={`tl-row${moving ? " is-moving" : ""}`}>
                            <div
                              role="button"
                              tabIndex={0}
                              className={`tl-bar${task.completedAt ? " is-done" : ""}${box.clipStart ? " clip-start" : ""}${box.clipEnd ? " clip-end" : ""}`}
                              style={{
                                left: box.left,
                                width: box.width,
                                background: tint(task.listColor),
                                borderLeftColor: task.listColor,
                              }}
                              title={`${task.title}\n${formatWhen(task)} · ${task.listName}`}
                              aria-label={`${task.title}, ${formatWhen(task)}`}
                              onPointerDown={(event) => beginDrag(event, task, "move")}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault();
                                  setOpen({ task, rect: event.currentTarget.getBoundingClientRect() });
                                }
                              }}
                            >
                              <span
                                className="tl-handle start"
                                onPointerDown={(event) => {
                                  event.stopPropagation();
                                  beginDrag(event, task, "start");
                                }}
                              />
                              {task.priority !== "none" && <i className={`tl-prio ${task.priority}`} />}
                              {box.width >= 52 && <span className="tl-bar-title">{task.title}</span>}
                              {task.repeat && box.width > 110 && <span className="tl-repeat">↻</span>}
                              <span
                                className="tl-handle end"
                                onPointerDown={(event) => {
                                  event.stopPropagation();
                                  beginDrag(event, task, "end");
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                      <div className="tl-add" onClick={(event) => openDraft(event, group.id)} title="Click a date to add a task">
                        <span>＋ Add task</span>
                      </div>
                    </div>
                  </section>
                );
              })}
              {groups.length === 0 && <p className="tl-empty">No tasks scheduled in this range. Drag one in from the right panel.</p>}
            </div>
          </div>
        </div>
        <aside className="tl-side">
          <header>
            <h2>Schedule Tasks</h2>
            <span className="count">{undated.length}</span>
          </header>
          <p className="hint">Tasks without dates. Drag one onto the timeline to schedule it.</p>
          <div className="tl-unsched-list">
            {undated.map((task) => (
              <div
                key={task.id}
                className="tl-unsched"
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/plain", task.id);
                  event.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => setDropIndex(null)}
              >
                <Check priority={task.priority} onClick={() => void toggle(task)} />
                <div
                  role="button"
                  tabIndex={0}
                  className="tl-unsched-title"
                  onClick={(event) => setOpen({ task, rect: event.currentTarget.getBoundingClientRect() })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setOpen({ task, rect: event.currentTarget.getBoundingClientRect() });
                    }
                  }}
                >
                  <strong>{task.title}</strong>
                  <small>
                    <i style={{ background: task.listColor }} />
                    {task.listName}
                  </small>
                </div>
              </div>
            ))}
            {undated.length === 0 && <p className="empty">Nothing unscheduled.</p>}
          </div>
        </aside>
      </div>
      {draft && (
        <>
          <div className="tl-draft-backdrop" onMouseDown={() => setDraft(null)} />
          <form className="tl-draft" style={{ left: draft.x, top: draft.y }} onSubmit={createDraft}>
            <small>
              {format(parseStamp(draft.day), "EEE, MMM d")} · {draftList?.emoji} {draftList?.name}
            </small>
            <input
              autoFocus
              value={draftTitle}
              placeholder="Task name, Enter to add"
              aria-label="Task name"
              onChange={(event) => setDraftTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setDraft(null);
              }}
            />
          </form>
        </>
      )}
      {open && (
        <TaskDetail
          task={open.task}
          anchor={open.rect}
          lists={lists}
          tags={tags}
          onClose={() => setOpen(null)}
          onPatch={(body) => patchTask(open.task, body)}
          onToggle={() => toggle(open.task)}
          onDelete={() => remove(open.task)}
          onAddSubtask={(title) => addSubtask(open.task, title)}
          onToggleSubtask={(sub) => toggle(sub)}
          onDeleteSubtask={(sub) => remove(sub)}
          onReorderSubtasks={async (ids) => {
            await api("/api/tasks/reorder", { method: "POST", body: JSON.stringify({ ids }) });
            await refresh();
          }}
          onAddReminder={async (spec) => {
            await api(`/api/tasks/${open.task.id}/reminders`, { method: "POST", body: JSON.stringify(spec) });
            await refresh();
          }}
          onDeleteReminder={async (reminderId) => {
            await api(`/api/tasks/${open.task.id}/reminders/${reminderId}`, { method: "DELETE" });
            await refresh();
          }}
        />
      )}
    </div>
  );
}
