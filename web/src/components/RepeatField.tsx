import { useEffect, useState } from "react";
import { dayStamp } from "../format";
import { blankCustom, repeatLabel, type Ordinal, type RepeatRule, type RepeatUnit } from "../repeat";
import type { Task } from "../types";

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEK_LABEL = ["S", "M", "T", "W", "T", "F", "S"];
const ORDINALS: Ordinal[] = ["first", "second", "third", "fourth", "fifth", "last"];

export function RepeatField({ task, dated, onPatch }: { task: Task; dated: boolean; onPatch: (patch: Record<string, unknown>) => Promise<void> }) {
  const [draft, setDraft] = useState<Extract<RepeatRule, { kind: "custom" }> | null>(null);
  const [until, setUntil] = useState(task.repeatUntil ?? "");
  const [count, setCount] = useState(task.repeatLeft ? String(task.repeatLeft) : "10");
  const [end, setEnd] = useState<"never" | "date" | "count">(task.repeatLeft ? "count" : task.repeatUntil ? "date" : "never");
  const rule = task.repeat;
  const value = draft ? "custom" : (rule?.kind ?? "");

  useEffect(() => {
    setDraft(null);
    setUntil(task.repeatUntil ?? "");
    setCount(task.repeatLeft ? String(task.repeatLeft) : "10");
    setEnd(task.repeatLeft ? "count" : task.repeatUntil ? "date" : "never");
  }, [task.id]);

  function openCustom() {
    const next = blankCustom(task.startAt, rule);
    setDraft(next);
    setUntil(task.repeatUntil ?? "");
    setCount(task.repeatLeft ? String(task.repeatLeft) : "10");
    setEnd(task.repeatLeft ? "count" : task.repeatUntil ? "date" : "never");
  }

  async function choose(next: string) {
    if (next === "custom") {
      openCustom();
      return;
    }
    setDraft(null);
    if (!next) await onPatch({ repeat: null, repeatUntil: null, repeatLeft: null });
    else await onPatch({ repeat: next });
  }

  async function saveEnd(nextEnd: "never" | "date" | "count", nextUntil = until, nextCount = count) {
    setEnd(nextEnd);
    if (nextEnd === "date") await onPatch({ repeatUntil: nextUntil || null, repeatLeft: null });
    else if (nextEnd === "count") await onPatch({ repeatUntil: null, repeatLeft: Number(nextCount) || 1 });
    else await onPatch({ repeatUntil: null, repeatLeft: null });
  }

  const summary = repeatLabel(rule, task.startAt, task.repeatUntil, task.repeatLeft);

  return (
    <div className="repeat-box">
      <label>
        Repeat
        <select aria-label="Repeat" value={value} onChange={(event) => void choose(event.target.value)}>
          <option value="">None</option>
          <option value="daily" disabled={!dated}>Daily</option>
          <option value="weekly" disabled={!dated}>Weekly</option>
          <option value="monthly" disabled={!dated}>Monthly</option>
          <option value="yearly" disabled={!dated}>Yearly</option>
          <option value="weekday" disabled={!dated}>Every weekday</option>
          <option value="custom">Custom</option>
        </select>
      </label>
      {rule && !draft && <p className="muted">{summary}</p>}
      {rule && !draft && (
        <div className="seg">
          <span className="seg-label">Ends</span>
          <button type="button" className={end === "never" && !task.repeatUntil && !task.repeatLeft ? "on" : ""} onClick={() => void saveEnd("never")}>
            Endless
          </button>
          <button type="button" className={task.repeatUntil ? "on" : ""} onClick={() => void saveEnd("date", until || dayStamp(new Date()))}>
            On date
          </button>
          <button type="button" className={task.repeatLeft ? "on" : ""} onClick={() => void saveEnd("count")}>
            After
          </button>
          {task.repeatUntil && (
            <input
              type="date"
              aria-label="Repeat ends on"
              value={task.repeatUntil}
              onChange={(event) => {
                setUntil(event.target.value);
                void saveEnd("date", event.target.value);
              }}
            />
          )}
          {task.repeatLeft != null && (
            <input
              type="number"
              min={1}
              max={999}
              aria-label="Repeat count"
              value={task.repeatLeft}
              onChange={(event) => {
                setCount(event.target.value);
                void saveEnd("count", until, event.target.value);
              }}
            />
          )}
        </div>
      )}
      {draft && (
        <CustomEditor
          draft={draft}
          dated={dated}
          end={end}
          until={until}
          count={count}
          onChange={setDraft}
          onEnd={(nextEnd, nextUntil, nextCount) => {
            setEnd(nextEnd);
            if (nextUntil !== undefined) setUntil(nextUntil);
            if (nextCount !== undefined) setCount(nextCount);
          }}
          onCancel={() => setDraft(null)}
          onSave={() => {
            const repeatUntil = end === "date" ? until || null : null;
            const repeatLeft = end === "count" ? Number(count) || 1 : null;
            setDraft(null);
            return onPatch({ repeat: draft, repeatUntil, repeatLeft });
          }}
        />
      )}
    </div>
  );
}

function CustomEditor({
  draft,
  dated,
  end,
  until,
  count,
  onChange,
  onEnd,
  onCancel,
  onSave,
}: {
  draft: Extract<RepeatRule, { kind: "custom" }>;
  dated: boolean;
  end: "never" | "date" | "count";
  until: string;
  count: string;
  onChange: (rule: Extract<RepeatRule, { kind: "custom" }>) => void;
  onEnd: (end: "never" | "date" | "count", until?: string, count?: string) => void;
  onCancel: () => void;
  onSave: () => Promise<void>;
}) {
  const needsDate = draft.basis !== "dates" && !dated;
  return (
    <div className="custom-repeat">
      <select aria-label="Repeat basis" value={draft.basis} onChange={(event) => onChange({ ...draft, basis: event.target.value as typeof draft.basis })}>
        <option value="due">By due date</option>
        <option value="completion">By completion date</option>
        <option value="dates">By specific dates</option>
      </select>
      {draft.basis !== "dates" && (
        <div className="seg">
          <span className="seg-label">Every</span>
          <input
            type="number"
            min={1}
            max={999}
            aria-label="Repeat interval"
            value={draft.every}
            onChange={(event) => onChange({ ...draft, every: Math.max(1, Number(event.target.value) || 1) })}
          />
          <select aria-label="Repeat unit" value={draft.unit} onChange={(event) => onChange({ ...draft, unit: event.target.value as RepeatUnit })}>
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="month">Month</option>
            <option value="year">Year</option>
          </select>
        </div>
      )}
      {draft.basis === "due" && draft.unit === "week" && (
        <div className="day-grid">
          {WEEK_ORDER.map((day) => (
            <button
              key={day}
              type="button"
              className={draft.weekdays.includes(day) ? "on" : ""}
              onClick={() => {
                const weekdays = draft.weekdays.includes(day) ? draft.weekdays.filter((item) => item !== day) : [...draft.weekdays, day].sort();
                onChange({ ...draft, weekdays });
              }}
            >
              {WEEK_LABEL[day]}
            </button>
          ))}
        </div>
      )}
      {draft.basis === "due" && draft.unit === "month" && (
        <>
          <div className="seg">
            {(
              [
                ["each", "Each"],
                ["on", "On the"],
                ["workday", "Workday"],
              ] as const
            ).map(([mode, label]) => (
              <button key={mode} type="button" className={draft.monthMode === mode ? "on" : ""} onClick={() => onChange({ ...draft, monthMode: mode })}>
                {label}
              </button>
            ))}
          </div>
          {draft.monthMode === "each" && (
            <div className="month-days">
              {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                <button
                  key={day}
                  type="button"
                  className={draft.monthDays.includes(day) ? "on" : ""}
                  onClick={() => {
                    const monthDays = draft.monthDays.includes(day) ? draft.monthDays.filter((item) => item !== day) : [...draft.monthDays, day].sort((a, b) => a - b);
                    onChange({ ...draft, monthDays });
                  }}
                >
                  {day}
                </button>
              ))}
              <button
                type="button"
                className={draft.monthDays.includes(32) ? "on" : ""}
                onClick={() => {
                  const monthDays = draft.monthDays.includes(32) ? draft.monthDays.filter((item) => item !== 32) : [...draft.monthDays, 32];
                  onChange({ ...draft, monthDays });
                }}
              >
                Last
              </button>
            </div>
          )}
          {draft.monthMode === "on" && (
            <div className="seg">
              <select aria-label="Week of month" value={draft.ordinal} onChange={(event) => onChange({ ...draft, ordinal: event.target.value as Ordinal })}>
                {ORDINALS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <select aria-label="Weekday" value={draft.weekday} onChange={(event) => onChange({ ...draft, weekday: Number(event.target.value) })}>
                {WEEK_ORDER.map((day) => (
                  <option key={day} value={day}>
                    {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][day]}
                  </option>
                ))}
              </select>
            </div>
          )}
          {draft.monthMode === "workday" && (
            <select aria-label="Workday" value={draft.workday} onChange={(event) => onChange({ ...draft, workday: event.target.value as "first" | "last" })}>
              <option value="first">First workday</option>
              <option value="last">Last workday</option>
            </select>
          )}
        </>
      )}
      {((draft.basis === "due" && draft.unit === "day") || (draft.basis === "due" && draft.unit === "month" && draft.monthMode === "each") || (draft.basis === "completion" && draft.unit === "day")) && (
        <label className="checkline">
          <input type="checkbox" checked={draft.skipWeekends} onChange={(event) => onChange({ ...draft, skipWeekends: event.target.checked })} />
          Skip weekends
        </label>
      )}
      {draft.basis === "dates" && <DatePicker dates={draft.dates} onChange={(dates) => onChange({ ...draft, dates })} />}
      <div className="seg">
        <span className="seg-label">Ends</span>
        <button type="button" className={end === "never" ? "on" : ""} onClick={() => onEnd("never")}>
          Endless
        </button>
        <button type="button" className={end === "date" ? "on" : ""} onClick={() => onEnd("date", until || dayStamp(new Date()))}>
          On date
        </button>
        <button type="button" className={end === "count" ? "on" : ""} onClick={() => onEnd("count", undefined, count || "10")}>
          After
        </button>
        {end === "date" && <input type="date" aria-label="Repeat ends on" value={until} onChange={(event) => onEnd("date", event.target.value)} />}
        {end === "count" && (
          <input type="number" min={1} max={999} aria-label="Repeat count" value={count} onChange={(event) => onEnd("count", undefined, event.target.value)} />
        )}
      </div>
      {needsDate && <p className="muted">Set a date before saving this repeat.</p>}
      <div className="seg">
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          disabled={needsDate || (draft.basis === "dates" && draft.dates.length === 0) || (draft.basis === "due" && draft.unit === "week" && draft.weekdays.length === 0) || (draft.basis === "due" && draft.unit === "month" && draft.monthMode === "each" && draft.monthDays.length === 0)}
          onClick={() => void onSave()}
        >
          Save
        </button>
      </div>
    </div>
  );
}

function DatePicker({ dates, onChange }: { dates: string[]; onChange: (dates: string[]) => void }) {
  const [cursor, setCursor] = useState(() => {
    const first = dates[0] ? new Date(Number(dates[0].slice(0, 4)), Number(dates[0].slice(5, 7)) - 1, 1) : new Date();
    return first;
  });
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const cells = [...Array.from({ length: offset }, () => ""), ...Array.from({ length: count }, (_, index) => String(index + 1))];
  return (
    <div>
      <div className="seg">
        <button type="button" aria-label="Previous month" onClick={() => setCursor(new Date(year, month - 1, 1))}>
          ‹
        </button>
        <span>{cursor.toLocaleString("en", { month: "long", year: "numeric" })}</span>
        <button type="button" aria-label="Next month" onClick={() => setCursor(new Date(year, month + 1, 1))}>
          ›
        </button>
      </div>
      <div className="day-grid">
        {["M", "T", "W", "T", "F", "S", "S"].map((label, index) => (
          <span key={`${label}${index}`} className="muted">
            {label}
          </span>
        ))}
        {cells.map((cell, index) => {
          if (!cell) return <span key={`e${index}`} />;
          const stamp = `${year}-${String(month + 1).padStart(2, "0")}-${cell.padStart(2, "0")}`;
          return (
            <button
              key={stamp}
              type="button"
              className={dates.includes(stamp) ? "on" : ""}
              onClick={() => onChange(dates.includes(stamp) ? dates.filter((item) => item !== stamp) : [...dates, stamp].sort())}
            >
              {cell}
            </button>
          );
        })}
      </div>
    </div>
  );
}
