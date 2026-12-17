import { addDays, format } from "date-fns";
import { Donut, TrendBars } from "./charts";
import { PeriodNav, SelectPill } from "./controls";
import { delta, focusLabel, shortFocus } from "./util";
import type { StatRange, StatsPayload } from "./types";
import { parseStamp } from "../../format";

const RANGE_OPTIONS: { value: StatRange; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

function Delta({ now, previous, suffix, format }: { now: number; previous: number; suffix: string; format?: (value: number) => string }) {
  const { text, direction } = delta(now, previous, suffix, format);
  return (
    <span className={`stat-delta${direction > 0 ? " up" : direction < 0 ? " down" : ""}`}>
      {text}
      {direction !== 0 && <i aria-hidden="true">{direction > 0 ? "↑" : "↓"}</i>}
    </span>
  );
}

function Timeline({ data }: { data: StatsPayload }) {
  const start = parseStamp(data.focus.timelineFrom);
  const days = Array.from({ length: 7 }, (_, index) => addDays(start, index));
  const byKey = new Map(data.focus.timeline.map((cell) => [`${cell.day}-${cell.hour}`, cell.sec]));
  const peak = Math.max(1, ...data.focus.timeline.map((cell) => cell.sec));

  return (
    <div className="stat-timeline">
      <div className="stat-timeline-hours">
        {Array.from({ length: 24 }, (_, hour) => (
          <span key={hour}>{hour % 4 === 0 ? `${String(hour).padStart(2, "0")}:00` : ""}</span>
        ))}
      </div>
      <div className="stat-timeline-grid">
        {days.map((day) => {
          const key = format(day, "yyyy-MM-dd");
          return (
            <div key={key} className={`stat-timeline-col${key === format(new Date(), "yyyy-MM-dd") ? " today" : ""}`}>
              {Array.from({ length: 24 }, (_, hour) => {
                const sec = byKey.get(`${key}-${hour}`) ?? 0;
                const alpha = sec > 0 ? 0.18 + 0.75 * Math.min(1, sec / peak) : 0;
                return (
                  <i
                    key={hour}
                    className="stat-timeline-cell"
                    style={sec > 0 ? { background: `rgba(71, 114, 250, ${alpha.toFixed(2)})` } : undefined}
                    title={sec > 0 ? `${format(day, "MMM d")} ${String(hour).padStart(2, "0")}:00 · ${shortFocus(sec)}` : undefined}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="stat-timeline-days">
        {days.map((day) => (
          <span key={day.toISOString()}>{format(day, "EEE")}</span>
        ))}
      </div>
    </div>
  );
}

function Records({ data }: { data: StatsPayload }) {
  const groups: { day: string; items: StatsPayload["focus"]["records"] }[] = [];
  for (const record of data.focus.records) {
    const last = groups[groups.length - 1];
    if (last && last.day === record.day) last.items.push(record);
    else groups.push({ day: record.day, items: [record] });
  }
  const today = format(new Date(), "yyyy-MM-dd");
  const yesterday = format(addDays(new Date(), -1), "yyyy-MM-dd");

  return (
    <div className="stat-records">
      {groups.length === 0 && <p className="stat-records-empty">No focus records in this range.</p>}
      {groups.map((group) => (
        <div key={group.day} className="stat-record-group">
          <h3>{group.day === today ? "Today" : group.day === yesterday ? "Yesterday" : format(parseStamp(group.day), "MMM d")}</h3>
          {group.items.map((record) => (
            <div key={record.id} className="stat-record">
              <i style={{ background: record.color }} />
              <div className="stat-record-copy">
                <span>{record.title}</span>
                <small>
                  {format(parseStamp(record.startedAt), "h:mm a")} – {format(parseStamp(record.endedAt), "h:mm a")}
                </small>
              </div>
              <b>{shortFocus(record.sec)}</b>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function FocusTab({
  data,
  range,
  onRange,
  onPrev,
  onNext,
  onPrevWeek,
  onNextWeek,
}: {
  data: StatsPayload;
  range: StatRange;
  onRange: (range: StatRange) => void;
  onPrev: () => void;
  onNext: () => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
}) {
  const focus = data.focus;
  const detailsTotal = focus.details.reduce((sum, segment) => sum + segment.value, 0);

  return (
    <>
      <section className="stat-card stat-focus-overview">
        <header>
          <h2>Overview</h2>
        </header>
        <div className="stat-four">
          <div className="stat-metric">
            <strong>{focus.todayPomo}</strong>
            <span>Today&apos;s Pomo</span>
            <Delta now={focus.todayPomo} previous={focus.todayPomoPrev} suffix="yesterday" />
          </div>
          <div className="stat-metric">
            <strong>{focus.totalPomo}</strong>
            <span>Total Pomo</span>
          </div>
          <div className="stat-metric">
            <strong>{focusLabel(focus.todayFocusSec)}</strong>
            <span>Today&apos;s Focus</span>
            <Delta now={focus.todayFocusSec} previous={focus.todayFocusPrevSec} suffix="yesterday" format={shortFocus} />
          </div>
          <div className="stat-metric">
            <strong>{focusLabel(focus.totalFocusSec)}</strong>
            <span>Total Focus Duration</span>
          </div>
        </div>
      </section>

      <div className="stat-grid stat-grid-split">
        <section className="stat-card">
          <header>
            <h2>Details</h2>
            <div className="stat-controls">
              <SelectPill value={range} options={RANGE_OPTIONS} onChange={onRange} label="Focus details range" />
              <PeriodNav label={data.task.rangeLabel} hint={data.task.hint} onPrev={onPrev} onNext={onNext} />
            </div>
          </header>
          <div className="stat-donut-wrap">
            <Donut
              segments={focus.details}
              center={detailsTotal > 0 ? focusLabel(detailsTotal) : undefined}
              sub={detailsTotal > 0 ? "Focused" : undefined}
              label="Focus time by list"
            />
          </div>
        </section>

        <section className="stat-card">
          <header>
            <h2>Focus Record</h2>
          </header>
          <Records data={data} />
        </section>
      </div>

      <div className="stat-grid">
        <section className="stat-card">
          <header>
            <h2>Trends</h2>
            <div className="stat-controls">
              <PeriodNav label={focus.weekLabel} onPrev={onPrevWeek} onNext={onNextWeek} />
            </div>
          </header>
          <div className="stat-chart stat-trends">
            <p className="stat-average">
              Daily Average:<b>{shortFocus(focus.averageSec)}</b>
            </p>
            <TrendBars points={focus.trend} format={shortFocus} label="Focus time per weekday" />
          </div>
        </section>

        <section className="stat-card">
          <header>
            <h2>Timeline</h2>
            <div className="stat-controls">
              <PeriodNav label={focus.weekLabel} onPrev={onPrevWeek} onNext={onNextWeek} />
            </div>
          </header>
          <div className="stat-chart">
            <Timeline data={data} />
          </div>
        </section>
      </div>
    </>
  );
}
