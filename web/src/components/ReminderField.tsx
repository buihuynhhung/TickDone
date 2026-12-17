import { useEffect, useState } from "react";
import { ensureNotify } from "../reminders";
import type { Task, TaskReminder } from "../types";

const PRESETS: { value: number; label: string }[] = [
  { value: 0, label: "At start" },
  { value: -5, label: "5 min before" },
  { value: -15, label: "15 min before" },
  { value: -30, label: "30 min before" },
  { value: -60, label: "1 hour before" },
  { value: -120, label: "2 hours before" },
  { value: -1440, label: "1 day before" },
];

function span(minutes: number): string {
  const abs = Math.abs(minutes);
  if (abs === 0) return "At start";
  if (abs % 1440 === 0) return abs === 1440 ? "1 day before" : `${abs / 1440} days before`;
  if (abs % 60 === 0) return abs === 60 ? "1 hour before" : `${abs / 60} hours before`;
  return `${abs} min before`;
}

function chipLabel(reminder: TaskReminder): string {
  if (reminder.offsetMin != null) return span(reminder.offsetMin);
  if (reminder.at) return `Custom ${reminder.at.replace("T", " ")}`;
  return "Reminder";
}

type Spec = { offsetMin?: number; at?: string };

export function ReminderField({
  task,
  onAdd,
  onDelete,
}: {
  task: Task;
  onAdd: (spec: Spec) => Promise<void>;
  onDelete: (reminderId: string) => Promise<void>;
}) {
  const [preset, setPreset] = useState("0");
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dated = Boolean(task.startAt);

  useEffect(() => {
    setPreset("0");
    setError(null);
    const start = task.startAt;
    setCustom(start ? (start.includes("T") ? start : `${start}T09:00`) : "");
  }, [task.id, task.startAt]);

  async function add() {
    setError(null);
    const spec: Spec = preset === "custom" ? { at: custom } : { offsetMin: Number(preset) };
    if (preset === "custom" && !custom) return;
    setBusy(true);
    try {
      if ((await ensureNotify()) === "denied") setError("Notifications are blocked by the browser");
      await onAdd(spec);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the reminder");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="remind-box">
      <div className="remind-head">
        <span className="seg-label">Reminders</span>
        <div className="remind-list">
          {task.reminders.length === 0 && <span className="muted">None</span>}
          {task.reminders.map((reminder) => (
            <span key={reminder.id} className="remind-chip" title={reminder.dueAt ?? ""}>
              <span aria-hidden="true">🔔</span>
              {chipLabel(reminder)}
              {reminder.dueAt && <small>{reminder.dueAt.replace("T", " ").slice(5)}</small>}
              <button
                type="button"
                aria-label={`Remove reminder ${chipLabel(reminder)}`}
                onClick={() => void onDelete(reminder.id)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </div>
      <form
        className="remind-add"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <select
          value={preset}
          aria-label="Reminder time"
          onChange={(event) => setPreset(event.target.value)}
          disabled={!dated && preset !== "custom"}
        >
          {PRESETS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
          <option value="custom">Custom time…</option>
        </select>
        {preset === "custom" && (
          <input
            type="datetime-local"
            value={custom}
            aria-label="Custom reminder time"
            onChange={(event) => setCustom(event.target.value)}
          />
        )}
        <button type="submit" className="text-btn" disabled={busy || (!dated && preset !== "custom")}>
          Add
        </button>
      </form>
      {!dated && <span className="muted">Set a date to use reminders.</span>}
      {error && <span className="error">{error}</span>}
    </div>
  );
}
