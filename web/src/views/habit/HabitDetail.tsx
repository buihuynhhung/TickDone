import { format } from "date-fns";
import { useEffect, useState } from "react";
import { parseStamp } from "../../format";
import type { HabitDetail as HabitDetailData } from "../../types";
import {
  CalendarCheckIcon,
  ChevronLeftIcon,
  DotsIcon,
  FlameIcon,
  NoteIcon,
  PencilIcon,
  PlusIcon,
  RateIcon,
  StackIcon,
  SwitchIcon,
  TrashIcon,
} from "./icons";
import { MonthCalendar, monthLabel } from "./MonthCalendar";
import { dayUnit, inkFor } from "./util";

type StatItem = {
  label: string;
  value: string;
  unit: string;
  icon: React.ReactNode;
  tone: string;
  onClick?: () => void;
};

function StatBody({ stat, withSwitch }: { stat: StatItem; withSwitch?: boolean }) {
  return (
    <>
      <div className="habit-stat-label">
        <span className={`habit-stat-icon ${stat.tone}`}>{stat.icon}</span>
        <p>{stat.label}</p>
        {withSwitch && (
          <span className="habit-stat-switch">
            <SwitchIcon size={14} />
          </span>
        )}
      </div>
      <div className="habit-stat-value">
        <strong>{stat.value}</strong>
        <span>{stat.unit}</span>
      </div>
    </>
  );
}

export function HabitDetail({
  detail,
  canGoNext,
  month,
  onPrevMonth,
  onNextMonth,
  onToggle,
  onEditNote,
  onAddThought,
  onEdit,
  onDelete,
  onClose,
  suspended,
}: {
  detail: HabitDetailData;
  canGoNext: boolean;
  month: string;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToggle: (day: string, done: boolean) => void;
  onEditNote: (day: string) => void;
  onAddThought: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
  suspended: boolean;
}) {
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // TickTick's streak card flips between the live run and the personal best.
  const [streakMode, setStreakMode] = useState<"current" | "best">("current");

  useEffect(() => {
    setMenu(false);
    setConfirmDelete(false);
    setStreakMode("current");
  }, [detail.id]);

  useEffect(() => {
    if (suspended) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (menu) {
        event.stopPropagation();
        setMenu(false);
        setConfirmDelete(false);
        return;
      }
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [menu, onClose, suspended]);

  const streakValue = streakMode === "best" ? detail.best : detail.streak;
  const stats: StatItem[] = [
    {
      label: "Monthly check-ins",
      value: String(detail.month.checkins),
      unit: dayUnit(detail.month.checkins),
      icon: <CalendarCheckIcon size={16} />,
      tone: "green",
    },
    {
      label: "Total Check-Ins",
      value: String(detail.total),
      unit: dayUnit(detail.total),
      icon: <StackIcon size={16} />,
      tone: "blue",
    },
    {
      label: "Monthly check-in rate",
      value: String(detail.month.rate),
      unit: "%",
      icon: <RateIcon size={16} />,
      tone: "amber",
    },
    {
      label: streakMode === "best" ? "Best Streak" : "Current Streak",
      value: String(streakValue),
      unit: dayUnit(streakValue),
      icon: <FlameIcon size={16} />,
      tone: "red",
      onClick: () => setStreakMode((mode) => (mode === "best" ? "current" : "best")),
    },
  ];

  return (
    <section className="habit-detail" aria-label={`${detail.name} habit details`}>
      <header className="habit-detail-head">
        <button type="button" className="habit-detail-back" aria-label="Back to habits" onClick={onClose}>
          <ChevronLeftIcon size={18} />
        </button>
        <span className="habit-avatar big" style={{ background: detail.color, color: inkFor(detail.color) }} aria-hidden="true">
          {detail.icon || "✓"}
        </span>
        <h1 title={detail.name}>{detail.name}</h1>
        <div className="habit-detail-menu-wrap">
          <button
            type="button"
            className="habit-icon-btn"
            aria-label="Habit actions"
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => {
              setMenu((open) => !open);
              setConfirmDelete(false);
            }}
          >
            <DotsIcon size={20} />
          </button>
          {menu && (
            <>
              <div className="habit-menu-backdrop" onMouseDown={() => setMenu(false)} />
              <div className="habit-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    onEdit();
                  }}
                >
                  <PencilIcon size={15} /> Edit
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="danger"
                  onClick={() => {
                    if (!confirmDelete) {
                      setConfirmDelete(true);
                      return;
                    }
                    setMenu(false);
                    setConfirmDelete(false);
                    onDelete();
                  }}
                >
                  <TrashIcon size={15} /> {confirmDelete ? "Confirm delete" : "Delete"}
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      <div className="habit-detail-main">
        <div className="habit-stats">
          {stats.map((stat) =>
            stat.onClick ? (
              <button
                type="button"
                className="habit-stat clickable"
                key={stat.label}
                onClick={stat.onClick}
                aria-label="Switch between the current streak and the best streak"
              >
                <StatBody stat={stat} withSwitch />
              </button>
            ) : (
              <div className="habit-stat" key={stat.label}>
                <StatBody stat={stat} />
              </div>
            ),
          )}
        </div>

        <MonthCalendar
          detail={detail}
          canGoNext={canGoNext}
          onPrev={onPrevMonth}
          onNext={onNextMonth}
          onToggle={onToggle}
          onEditNote={onEditNote}
        />

        <div className="habit-log">
          <header>
            <h2>Habit Log on {monthLabel(month).split(" ")[0]}</h2>
            <button type="button" className="habit-log-add" aria-label="Add check-in thought" onClick={onAddThought}>
              <PlusIcon size={16} />
            </button>
          </header>
          {detail.thoughts.length === 0 ? (
            <p className="habit-log-empty">No check-in thoughts to share this month yet</p>
          ) : (
            <ul className="habit-thoughts">
              {detail.thoughts.map((thought) => (
                <li key={thought.day}>
                  <button type="button" onClick={() => onEditNote(thought.day)}>
                    <NoteIcon size={13} />
                    <span className="habit-thought-date">{format(parseStamp(thought.day), "MMM d")}</span>
                    <span className="habit-thought-text">{thought.note}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
