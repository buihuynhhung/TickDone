import { useState } from "react";
import { Donut } from "./charts";
import { PeriodNav, SelectPill } from "./controls";
import { delta } from "./util";
import type { StatRange, StatSegment, StatsPayload } from "./types";

const RANGE_OPTIONS: { value: StatRange; label: string }[] = [
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
];

type GroupBy = "list" | "priority" | "tag";

const GROUP_OPTIONS: { value: GroupBy; label: string }[] = [
  { value: "list", label: "List" },
  { value: "priority", label: "Priority" },
  { value: "tag", label: "Tag" },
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

function Legend({ segments }: { segments: StatSegment[] }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  if (total === 0) return null;
  return (
    <ul className="stat-legend">
      {segments.map((segment) => (
        <li key={segment.label}>
          <i style={{ background: segment.color }} />
          <span>{segment.label}</span>
          <b>{Math.round((segment.value / total) * 100)}%</b>
        </li>
      ))}
    </ul>
  );
}

export function TaskTab({
  data,
  range,
  onRange,
  onPrev,
  onNext,
}: {
  data: StatsPayload;
  range: StatRange;
  onRange: (range: StatRange) => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const [groupBy, setGroupBy] = useState<GroupBy>("list");
  const suffix = range === "day" ? "yesterday" : range === "week" ? "last week" : "last month";
  const task = data.task;
  const groups = task.groups[groupBy];

  return (
    <>
      <div className="stat-toolbar">
        <SelectPill value={range} options={RANGE_OPTIONS} onChange={onRange} label="Task statistics range" />
        <PeriodNav label={task.rangeLabel} hint={task.hint} onPrev={onPrev} onNext={onNext} />
      </div>

      <div className="stat-grid">
        <section className="stat-card stat-task-overview">
          <header>
            <h2>Overview</h2>
          </header>
          <div className="stat-two">
            <div className="stat-figure">
              <strong>{task.completed}</strong>
              <span>Completed Task</span>
              <Delta now={task.completed} previous={task.completedPrev} suffix={suffix} />
            </div>
            <div className="stat-figure">
              <strong>{task.rate}%</strong>
              <span>Completion Rate</span>
              <Delta now={task.rate} previous={task.ratePrev} suffix={suffix} format={(value) => `${value}%`} />
            </div>
          </div>
        </section>

        <section className="stat-card">
          <header>
            <h2>Completion Rate Distribution</h2>
          </header>
          <div className="stat-donut-wrap">
            <Donut
              segments={task.distribution}
              center={task.distribution.length > 0 ? `${task.rate}%` : undefined}
              sub={task.distribution.length > 0 ? "Completed" : undefined}
              label="Distribution of completed, overdue and in-progress tasks"
            />
          </div>
        </section>

        <section className="stat-card">
          <header>
            <h2>Classified Completion Statistics</h2>
            <SelectPill value={groupBy} options={GROUP_OPTIONS} onChange={setGroupBy} label="Group completed tasks by" />
          </header>
          <div className="stat-donut-wrap with-legend">
            <Donut segments={groups} label={`Completed tasks grouped by ${groupBy}`} />
            <Legend segments={groups} />
          </div>
        </section>
      </div>
    </>
  );
}
