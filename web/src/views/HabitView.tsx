import { format } from "date-fns";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { dayStamp, parseStamp } from "../format";
import type { Habit, HabitDetail as HabitDetailData } from "../types";
import { HabitDetail } from "./habit/HabitDetail";
import { HabitForm, type HabitDraft } from "./habit/HabitForm";
import { shiftMonth } from "./habit/MonthCalendar";
import { ThoughtForm } from "./habit/ThoughtForm";
import { CheckIcon, ChevronDownIcon, FlameIcon, PlusIcon, StackIcon } from "./habit/icons";
import { SECTIONS, dayUnit, inkFor } from "./habit/util";

const todayKey = () => dayStamp(new Date());
const currentMonth = () => todayKey().slice(0, 7);

export function HabitView() {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<HabitDetailData | null>(null);
  const [month, setMonth] = useState(currentMonth);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);
  const [thought, setThought] = useState<{ day: string; note: string } | null>(null);
  // Month/habit switches can overlap; only the newest detail response may land.
  const request = useRef(0);

  const load = useCallback(async () => {
    setHabits(await api<Habit[]>("/api/habits"));
  }, []);

  const loadDetail = useCallback(async (id: string, key: string) => {
    const token = ++request.current;
    const data = await api<HabitDetailData>(`/api/habits/${id}?month=${key}`);
    if (request.current === token) setDetail(data);
  }, []);

  useEffect(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load habits."));
  }, [load]);

  useEffect(() => {
    if (!selectedId) {
      request.current += 1;
      setDetail(null);
      return;
    }
    loadDetail(selectedId, month).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Could not load this habit.");
      setSelectedId(null);
    });
  }, [selectedId, month, loadDetail]);

  function report(err: unknown) {
    setError(err instanceof Error ? err.message : "Something went wrong.");
  }

  async function refresh(id: string, key = month) {
    await Promise.all([load(), loadDetail(id, key)]);
  }

  async function toggle(id: string, day: string, done: boolean) {
    try {
      await api(`/api/habits/${id}/logs`, { method: "POST", body: JSON.stringify({ day, done }) });
      setError("");
      // The detail pane belongs to the selected habit only; checking another row
      // must not swap its data underneath the open view.
      await load();
      if (id === selectedId) await loadDetail(id, month);
    } catch (err) {
      report(err);
    }
  }

  function select(id: string) {
    setMonth(currentMonth());
    setSelectedId(id);
  }

  async function saveHabit(draft: HabitDraft, habit?: Habit) {
    try {
      if (habit) {
        await api(`/api/habits/${habit.id}`, { method: "PATCH", body: JSON.stringify(draft) });
        setEditing(null);
        await refresh(habit.id);
      } else {
        const created = await api<{ id: string }>("/api/habits", { method: "POST", body: JSON.stringify(draft) });
        setCreating(false);
        await load();
        select(created.id);
      }
      setError("");
    } catch (err) {
      report(err);
    }
  }

  async function removeHabit(id: string) {
    try {
      await api(`/api/habits/${id}`, { method: "DELETE" });
      setSelectedId(null);
      setDetail(null);
      await load();
    } catch (err) {
      report(err);
    }
  }

  async function saveThought(day: string, note: string) {
    if (!selectedId) return;
    try {
      await api(`/api/habits/${selectedId}/logs`, {
        method: "POST",
        body: JSON.stringify({ day, done: true, note }),
      });
      setThought(null);
      const key = day.slice(0, 7);
      if (key === month) await refresh(selectedId);
      else {
        await load();
        setMonth(key);
      }
      setError("");
    } catch (err) {
      report(err);
    }
  }

  const week = habits[0]?.days ?? [];
  const today = todayKey();
  const editingHabit = editing;
  const suspended = Boolean(creating || editing || thought);

  return (
    <div className="habit-page">
      <div className="habit-board">
        <header className="habit-head">
          <h1>Habit</h1>
          <div className="habit-head-actions">
            <button
              type="button"
              className="habit-icon-btn"
              aria-label="New habit"
              title="New habit"
              onClick={() => setCreating(true)}
            >
              <PlusIcon size={20} />
            </button>
          </div>
        </header>

        {week.length > 0 && (
          <div className="habit-week">
            {week.map((item) => {
              const done = habits.filter((habit) => habit.days.some((day) => day.day === item.day && day.done)).length;
              const ratio = habits.length > 0 ? done / habits.length : 0;
              return (
                <div className={`habit-week-day${item.day === today ? " today" : ""}`} key={item.day}>
                  <span>{format(parseStamp(item.day), "EEE")}</span>
                  <strong>{format(parseStamp(item.day), "d")}</strong>
                  <DayRing ratio={ratio} label={`${done} of ${habits.length} habits checked in`} />
                </div>
              );
            })}
          </div>
        )}

        <div className="habit-scroll">
          {error && <p className="error">{error}</p>}
          {habits.length === 0 && !error && (
            <div className="habit-empty">
              <p>No habits yet.</p>
              <button type="button" className="primary" onClick={() => setCreating(true)}>
                Add habit
              </button>
            </div>
          )}
          {SECTIONS.map((section) => {
            const rows = habits.filter((habit) => habit.section === section.key);
            if (rows.length === 0) return null;
            const closed = collapsed[section.key] ?? false;
            return (
              <section className="habit-section" key={section.key}>
                <button
                  type="button"
                  className="habit-section-head"
                  aria-expanded={!closed}
                  onClick={() => setCollapsed((state) => ({ ...state, [section.key]: !closed }))}
                >
                  <span className={`habit-caret${closed ? " closed" : ""}`}>
                    <ChevronDownIcon size={12} />
                  </span>
                  <span className="habit-section-name">{section.label}</span>
                  <span className="habit-section-count">{rows.length}</span>
                </button>
                {!closed &&
                  rows.map((habit) => (
                    <div
                      key={habit.id}
                      className={`habit-row${selectedId === habit.id ? " on" : ""}`}
                      role="button"
                      tabIndex={0}
                      aria-pressed={selectedId === habit.id}
                      onClick={() => select(habit.id)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        select(habit.id);
                      }}
                    >
                      <span
                        className="habit-avatar"
                        style={{ background: habit.color, color: inkFor(habit.color) }}
                        aria-hidden="true"
                      >
                        {habit.icon || "✓"}
                      </span>
                      <div className="habit-row-text">
                        <p>{habit.name}</p>
                        <div className="habit-badges">
                          <span className="habit-badge total">
                            <StackIcon size={12} />
                            {habit.total} {dayUnit(habit.total)}
                          </span>
                          <span className="habit-badge streak">
                            <FlameIcon size={12} />
                            {habit.streak} {dayUnit(habit.streak)}
                          </span>
                        </div>
                      </div>
                      <div className="habit-row-days">
                        {habit.days.map((day) => (
                          <button
                            key={day.day}
                            type="button"
                            className={`habit-dot${day.done ? " on" : ""}`}
                            aria-label={`${habit.name} on ${day.day}${day.done ? ", checked in" : ""}`}
                            aria-pressed={day.done}
                            onClick={(event) => {
                              event.stopPropagation();
                              void toggle(habit.id, day.day, !day.done);
                            }}
                          >
                            {day.done ? <CheckIcon size={13} /> : null}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
              </section>
            );
          })}
        </div>
      </div>

      {detail && selectedId && (
        <HabitDetail
          detail={detail}
          month={month}
          canGoNext={month < currentMonth()}
          suspended={suspended}
          onPrevMonth={() => setMonth(shiftMonth(month, -1))}
          onNextMonth={() => setMonth(shiftMonth(month, 1))}
          onToggle={(day, done) => void toggle(selectedId, day, done)}
          onEditNote={(day) => {
            const cell = detail.days.find((item) => item.day === day);
            setThought({ day, note: cell?.note ?? "" });
          }}
          onAddThought={() => {
            // A thought belongs to the month on screen, so a habit read in
            // October does not silently jump the view to November.
            const day = month === currentMonth() ? detail.today : `${month}-01`;
            const cell = detail.days.find((item) => item.day === day);
            setThought({ day, note: cell?.note ?? "" });
          }}
          onEdit={() => {
            const habit = habits.find((item) => item.id === selectedId);
            if (habit) setEditing(habit);
          }}
          onDelete={() => void removeHabit(selectedId)}
          onClose={() => setSelectedId(null)}
        />
      )}

      {creating && <HabitForm onClose={() => setCreating(false)} onSave={(draft) => saveHabit(draft)} />}
      {editingHabit && (
        <HabitForm
          habit={editingHabit}
          onClose={() => setEditing(null)}
          onSave={(draft) => saveHabit(draft, editingHabit)}
        />
      )}
      {thought && (
        <ThoughtForm
          day={thought.day}
          note={thought.note}
          onClose={() => setThought(null)}
          onSave={saveThought}
        />
      )}
    </div>
  );
}

/** Week-strip ring: share of habits checked in on that day. */
function DayRing({ ratio, label }: { ratio: number; label: string }) {
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, ratio));
  return (
    <svg className="habit-ring" viewBox="0 0 24 24" width="24" height="24" role="img" aria-label={label}>
      <circle cx="12" cy="12" r={radius} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2.6" />
      {clamped > 0 && (
        <circle
          cx="12"
          cy="12"
          r={radius}
          fill="none"
          stroke="var(--blue)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          transform="rotate(-90 12 12)"
        />
      )}
    </svg>
  );
}

