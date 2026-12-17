import { format } from "date-fns";
import { parseStamp } from "../../format";
import type { HabitDetail } from "../../types";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "./icons";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function monthLabel(key: string): string {
  return format(parseStamp(`${key}-01`), "MMMM yyyy");
}

export function shiftMonth(key: string, delta: number): string {
  const first = parseStamp(`${key}-01`);
  return format(new Date(first.getFullYear(), first.getMonth() + delta, 1), "yyyy-MM");
}

/** The month grid TickTick shows in the habit detail: whole weeks, arrows, tappable days. */
export function MonthCalendar({
  detail,
  canGoNext,
  onPrev,
  onNext,
  onToggle,
  onEditNote,
}: {
  detail: HabitDetail;
  canGoNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggle: (day: string, done: boolean) => void;
  onEditNote: (day: string) => void;
}) {
  const weeks: HabitDetail["days"][] = [];
  for (let i = 0; i < detail.days.length; i += 7) weeks.push(detail.days.slice(i, i + 7));

  return (
    <div className="habit-cal">
      <div className="habit-cal-title">
        <button type="button" className="habit-cal-nav" aria-label="Previous month" onClick={onPrev}>
          <ChevronLeftIcon size={18} />
        </button>
        <span>{monthLabel(detail.month.key)}</span>
        <button
          type="button"
          className="habit-cal-nav"
          aria-label="Next month"
          disabled={!canGoNext}
          onClick={onNext}
        >
          <ChevronRightIcon size={18} />
        </button>
      </div>
      <div className="habit-cal-week">
        {WEEKDAYS.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className="habit-cal-grid">
        {weeks.map((week) => (
          <div className="habit-cal-row" key={week[0]?.day}>
            {week.map((cell) => {
              const inMonth = cell.day.startsWith(detail.month.key);
              const parts = cell.day.split("-");
              return (
                <div className={`habit-cal-cell${inMonth ? "" : " out"}`} key={cell.day}>
                  <span className={`habit-cal-num${cell.day === detail.today ? " today" : ""}`}>
                    {Number(parts[2])}
                  </span>
                  <button
                    type="button"
                    className={`habit-cal-dot${cell.done ? " on" : ""}${cell.day === detail.today ? " today" : ""}`}
                    aria-label={`${cell.day}${cell.done ? " checked in" : " not checked in"}`}
                    aria-pressed={cell.done}
                    title={cell.note || undefined}
                    onClick={() => onToggle(cell.day, !cell.done)}
                  >
                    {cell.done ? <CheckIcon size={15} /> : null}
                  </button>
                  {cell.note ? (
                    <button
                      type="button"
                      className="habit-cal-note"
                      aria-label={`Check-in thought for ${cell.day}`}
                      onClick={() => onEditNote(cell.day)}
                    />
                  ) : (
                    <span className="habit-cal-note-space" aria-hidden="true" />
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
