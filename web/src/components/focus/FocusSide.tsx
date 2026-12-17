import { format } from "date-fns";
import { useEffect, useRef } from "react";
import { formatMinutes, parseStamp } from "../../format";
import type { FocusSession, FocusState } from "../../types";

const HOUR = 46;
const DAY_MIN = 24 * 60;

function minutesOf(stamp: string): number {
  const date = parseStamp(stamp);
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

function hhmm(stamp: string): string {
  return format(parseStamp(stamp), "HH:mm");
}

/** Overview values read "0m" rather than "0s" so the four cards stay in one unit. */
function duration(seconds: number | undefined): string {
  return seconds && seconds > 0 ? formatMinutes(seconds) : "0m";
}

export function FocusSide({
  sessions,
  selectedId,
  onSelect,
  note,
  noteMeta,
  onNoteChange,
  stats,
}: {
  sessions: FocusSession[];
  selectedId: string | null;
  onSelect: (sessionId: string) => void;
  note: string;
  noteMeta: string;
  onNoteChange: (value: string) => void;
  stats: FocusState | null;
}) {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const starts = sessions.map((session) => minutesOf(session.startedAt));
  const ends = sessions.map((session) => (session.endedAt ? minutesOf(session.endedAt) : nowMin));
  // The window always covers working hours, then widens to hold whatever the day holds.
  const earliest = Math.min(6 * 60, nowMin, ...starts);
  const latest = Math.max(21 * 60, nowMin, ...ends);
  const from = Math.max(0, Math.floor(earliest / 60) * 60 - 30);
  const to = Math.min(DAY_MIN, Math.ceil(latest / 60) * 60 + 30);
  const height = ((to - from) / 60) * HOUR;
  const hours: number[] = [];
  for (let hour = Math.ceil(from / 60); hour <= Math.floor(to / 60); hour += 1) hours.push(hour);

  const scroller = useRef<HTMLDivElement | null>(null);
  const centred = useRef(false);
  const lastCount = useRef(-1);
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    if (lastCount.current === sessions.length && centred.current) return;
    lastCount.current = sessions.length;
    centred.current = true;
    element.scrollTop = Math.max(0, ((nowMin - from) / 60) * HOUR - element.clientHeight * 0.55);
  }, [sessions.length, nowMin, from]);

  const streak = stats?.streak ?? 0;

  return (
    <aside className="focus-side">
      <header className="focus-side-head">
        <h2>Overview</h2>
        {streak > 0 && <span className="focus-streak">{streak}-day streak</span>}
      </header>

      <div className="focus-overview">
        <div className="focus-stat">
          <span>Today's Pomos</span>
          <strong>{stats?.todayCount ?? 0}</strong>
        </div>
        <div className="focus-stat">
          <span>Today's Focus</span>
          <strong>{duration(stats?.todaySec)}</strong>
        </div>
        <div className="focus-stat">
          <span>Total Pomos</span>
          <strong>{stats?.totalCount ?? 0}</strong>
        </div>
        <div className="focus-stat">
          <span>Total Focus Duration</span>
          <strong>{duration(stats?.totalSec)}</strong>
        </div>
      </div>

      <div className="focus-timeline" ref={scroller}>
        <div className="timeline" style={{ height }}>
          {hours.map((hour) => (
            <div key={hour} className="timeline-line" style={{ top: ((hour * 60 - from) / 60) * HOUR }}>
              <span>{String(hour % 24).padStart(2, "0")}</span>
            </div>
          ))}
          {sessions.map((session) => {
            const start = Math.max(from, Math.min(to, minutesOf(session.startedAt)));
            const end = Math.max(start, Math.min(to, session.endedAt ? minutesOf(session.endedAt) : nowMin));
            const live = !session.endedAt;
            return (
              <button
                key={session.id}
                type="button"
                className={`timeline-block ${selectedId === session.id ? "on" : ""} ${live ? "live" : ""}`}
                style={{ top: ((start - from) / 60) * HOUR, height: Math.max(22, ((end - start) / 60) * HOUR) }}
                title={`${session.task?.title ?? (session.mode === "pomodoro" ? "Pomo" : "Stopwatch")} · ${formatMinutes(session.durationSec)}`}
                onClick={() => onSelect(session.id)}
              >
                {hhmm(session.startedAt)}-{session.endedAt ? hhmm(session.endedAt) : format(now, "HH:mm")}
                <small>{session.task?.title ?? (session.mode === "pomodoro" ? "Pomo" : "Stopwatch")}</small>
              </button>
            );
          })}
          {nowMin >= from && nowMin <= to && (
            <div className="timeline-now" style={{ top: ((nowMin - from) / 60) * HOUR }} />
          )}
          {sessions.length === 0 && (
            <p className="timeline-empty" style={{ top: ((nowMin - from) / 60) * HOUR + 10 }}>
              No focus yet today.
            </p>
          )}
        </div>
      </div>

      <div className="focus-note">
        <h3>Focus Note</h3>
        <span className="note-meta">{noteMeta}</span>
        <textarea
          value={note}
          placeholder="What do you have in mind?"
          onChange={(event) => onNoteChange(event.target.value)}
        />
      </div>
    </aside>
  );
}
