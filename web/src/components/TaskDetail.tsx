import { useEffect, useState } from "react";
import { formatWhen } from "../format";
import type { ListInfo, Tag, Task } from "../types";
import { Check } from "./Check";
import { PriorityPicker } from "./PriorityPicker";
import { ReminderField } from "./ReminderField";
import { RepeatField } from "./RepeatField";
import { useGroupDrag } from "./reorder";

function addHour(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  const total = Math.min(hour * 60 + minute + 60, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function TaskDetail({
  task,
  anchor,
  lists,
  tags,
  onClose,
  onPatch,
  onToggle,
  onDelete,
  onAddSubtask,
  onToggleSubtask,
  onDeleteSubtask,
  onReorderSubtasks,
  onAddReminder,
  onDeleteReminder,
}: {
  task: Task;
  anchor: DOMRect;
  lists: ListInfo[];
  tags: Tag[];
  onClose: () => void;
  onPatch: (patch: Record<string, unknown>) => Promise<void>;
  onToggle: () => Promise<void>;
  onDelete: () => Promise<void>;
  onAddSubtask?: (title: string) => Promise<void>;
  onToggleSubtask?: (task: Task) => Promise<void>;
  onDeleteSubtask?: (task: Task) => Promise<void>;
  onReorderSubtasks?: (ids: string[]) => Promise<void>;
  onAddReminder: (spec: { offsetMin?: number; at?: string }) => Promise<void>;
  onDeleteReminder: (reminderId: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  const [date, setDate] = useState(task.startAt?.slice(0, 10) ?? "");
  const [endDate, setEndDate] = useState(task.endAt?.slice(0, 10) ?? "");
  const [time, setTime] = useState(task.allDay ? "" : (task.startAt?.split("T")[1] ?? ""));
  const [endTime, setEndTime] = useState(task.allDay ? "" : (task.endAt?.split("T")[1] ?? ""));
  const [allDay, setAllDay] = useState(task.allDay || Boolean(task.startAt && !task.startAt.includes("T")));
  const drag = useGroupDrag((ids) => onReorderSubtasks?.(ids));
  const subGroup = `sub:${task.id}`;

  useEffect(() => {
    setTitle(task.title);
    setNotes(task.notes);
    setDate(task.startAt?.slice(0, 10) ?? "");
    setEndDate(task.endAt?.slice(0, 10) ?? "");
    setTime(task.allDay ? "" : (task.startAt?.split("T")[1] ?? ""));
    setEndTime(task.allDay ? "" : (task.endAt?.split("T")[1] ?? ""));
    setAllDay(task.allDay || Boolean(task.startAt && !task.startAt.includes("T")));
  }, [task]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const width = 380;
  let left = anchor.right + 10;
  if (left + width > window.innerWidth - 12) left = Math.max(12, anchor.left - width - 10);
  const top = Math.max(12, Math.min(anchor.top, window.innerHeight - 520));

  async function saveSchedule(next: { date: string; endDate: string; time: string; endTime: string; allDay: boolean }) {
    if (!next.date) {
      await onPatch({ startAt: null, endAt: null, allDay: false, repeat: null, repeatUntil: null, repeatLeft: null });
      return;
    }
    const end = next.endDate || next.date;
    if (next.allDay) {
      await onPatch({ startAt: next.date, endAt: end, allDay: true });
      return;
    }
    const start = next.time || "09:00";
    const stop = next.endTime || (next.time ? next.time : addHour(start));
    await onPatch({ startAt: `${next.date}T${start}`, endAt: `${end}T${stop}`, allDay: false });
  }

  const subs = drag.orderOf(subGroup, task.subtasks ?? []);
  const dated = Boolean(task.startAt || task.endAt);

  return (
    <>
      <div className="backdrop light" onMouseDown={onClose} />
      <section className="popover" style={{ left, top, width, maxHeight: `calc(100vh - ${top + 12}px)` }} onMouseDown={(event) => event.stopPropagation()}>
        <header className="popover-head">
          <Check priority={task.priority} done={Boolean(task.completedAt)} onClick={() => void onToggle()} />
          <div className="when strong">{formatWhen(task) || "No date"}</div>
          <PriorityPicker value={task.priority} onChange={(priority) => void onPatch({ priority })} />
        </header>
        <input
          className="title-input"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => {
            if (title.trim() && title.trim() !== task.title) void onPatch({ title: title.trim() });
          }}
        />
        <textarea
          className="notes"
          value={notes}
          placeholder="Write something"
          onChange={(event) => setNotes(event.target.value)}
          onBlur={() => {
            if (notes !== task.notes) void onPatch({ notes });
          }}
        />
        <div className="schedule">
          <label>
            Date
            <input
              type="date"
              value={date}
              onChange={(event) => {
                const next = event.target.value;
                setDate(next);
                void saveSchedule({ date: next, endDate, time, endTime, allDay });
              }}
            />
          </label>
          <label>
            End
            <input
              type="date"
              value={endDate}
              onChange={(event) => {
                const next = event.target.value;
                setEndDate(next);
                void saveSchedule({ date, endDate: next, time, endTime, allDay });
              }}
            />
          </label>
          <label className="checkline">
            <input
              type="checkbox"
              checked={allDay}
              onChange={(event) => {
                const next = event.target.checked;
                setAllDay(next);
                if (next) {
                  setTime("");
                  setEndTime("");
                  void saveSchedule({ date, endDate, time: "", endTime: "", allDay: true });
                  return;
                }
                const start = time || "09:00";
                const stop = endTime || addHour(start);
                setTime(start);
                setEndTime(stop);
                void saveSchedule({ date, endDate, time: start, endTime: stop, allDay: false });
              }}
            />
            All day
          </label>
          {!allDay && (
            <>
              <label>
                Start
                <input
                  type="time"
                  value={time}
                  onChange={(event) => {
                    const next = event.target.value;
                    const stop = next && (!endTime || endTime <= next) ? addHour(next) : endTime;
                    setTime(next);
                    if (stop !== endTime) setEndTime(stop);
                    void saveSchedule({ date, endDate, time: next, endTime: stop, allDay });
                  }}
                />
              </label>
              <label>
                Finish
                <input
                  type="time"
                  value={endTime}
                  onChange={(event) => {
                    const next = event.target.value;
                    setEndTime(next);
                    void saveSchedule({ date, endDate, time, endTime: next, allDay });
                  }}
                />
              </label>
            </>
          )}
        </div>
        {!task.parentId && <RepeatField key={task.id} task={task} dated={dated} onPatch={onPatch} />}
        <ReminderField task={task} onAdd={onAddReminder} onDelete={onDeleteReminder} />
        {!task.parentId && onAddSubtask && (
          <div className="subtasks">
            {subs.map((sub) => (
              <div key={sub.id} className="subtask-row" data-task-id={sub.id} data-group={subGroup}>
                <button
                  type="button"
                  className="drag-handle"
                  aria-label="Drag to reorder"
                  onPointerDown={(event) => drag.onPointerDown(subGroup, (task.subtasks ?? []).map((item) => item.id), sub.id, event)}
                >
                  ⋮⋮
                </button>
                <Check priority={sub.priority} done={Boolean(sub.completedAt)} onClick={() => void onToggleSubtask?.(sub)} />
                <span className={sub.completedAt ? "is-done" : ""}>{sub.title}</span>
                <button type="button" className="icon-btn" aria-label="Delete subtask" onClick={() => void onDeleteSubtask?.(sub)}>
                  ×
                </button>
              </div>
            ))}
            <form
              className="column-add"
              onSubmit={(event) => {
                event.preventDefault();
                const titleText = String(new FormData(event.currentTarget).get("title") ?? "").trim();
                event.currentTarget.reset();
                if (titleText) void onAddSubtask(titleText);
              }}
            >
              <input name="title" placeholder="Add a subtask" aria-label="Add a subtask" />
            </form>
          </div>
        )}
        <footer className="popover-foot">
          <select value={task.listId} disabled={Boolean(task.parentId)} onChange={(event) => void onPatch({ listId: event.target.value })}>
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.emoji} {list.name}
              </option>
            ))}
          </select>
          <div className="tag-picks">
            {tags.map((tag) => {
              const on = task.tags.some((item) => item.id === tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  className={`tag-pick${on ? " on" : ""}`}
                  style={{ borderColor: tag.color, color: on ? "#111" : tag.color, background: on ? tag.color : "transparent" }}
                  onClick={() => {
                    const tagIds = on ? task.tags.filter((item) => item.id !== tag.id).map((item) => item.id) : [...task.tags.map((item) => item.id), tag.id];
                    void onPatch({ tagIds });
                  }}
                >
                  #{tag.name}
                </button>
              );
            })}
            {tags.length === 0 && <span className="muted">No tags yet</span>}
          </div>
          <button type="button" className="danger" onClick={() => void onDelete()}>
            {task.deletedAt ? "Delete forever" : "Delete"}
          </button>
        </footer>
      </section>
    </>
  );
}
