import { HabitRing, LevelBadge, LineChart } from "./charts";
import { SelectPill } from "./controls";
import { focusLabel } from "./util";
import type { StatRange, StatsPayload } from "./types";

const RANGE_OPTIONS: { value: StatRange; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

function ChartCard({
  title,
  children,
  range,
  onRange,
}: {
  title: string;
  children: React.ReactNode;
  range: StatRange;
  onRange: (range: StatRange) => void;
}) {
  return (
    <section className="stat-card stat-chart-card">
      <header>
        <h2>{title}</h2>
        <SelectPill value={range} options={RANGE_OPTIONS} onChange={onRange} label={`${title} range`} />
      </header>
      <div className="stat-chart">{children}</div>
    </section>
  );
}

export function OverviewTab({
  data,
  range,
  onRange,
}: {
  data: StatsPayload;
  range: StatRange;
  onRange: (range: StatRange) => void;
}) {
  const { overview, series, habits, achievement, totals } = data;
  const completionMax = Math.max(20, ...series.completion.map((point) => point.value));
  const pomoMax = Math.max(20, ...series.pomo.map((point) => point.value));
  const focusSeconds = series.focus.map((point) => point.value);
  const focusMax = Math.max(300, ...focusSeconds);
  const scoreValues = achievement.history.map((point) => point.value);
  const scoreMin = Math.floor(Math.min(...scoreValues) / 5) * 5;
  const scorePeak = Math.ceil((Math.max(...scoreValues) + 1) / 5) * 5;
  const scoreTop = scorePeak > scoreMin ? scorePeak : scoreMin + 5;

  return (
    <>
      <div className="stat-strip">
        <div className="stat-strip-items">
          <span className="stat-strip-item">
            <b>{totals.tasks}</b> Tasks
          </span>
          <span className="stat-strip-item">
            <b>{totals.completed}</b> Completed
          </span>
          <span className="stat-strip-item">
            <b>{totals.lists}</b> Lists
          </span>
          <span className="stat-strip-item">
            <b>{totals.days}</b> Days
          </span>
        </div>
        <span className="stat-strip-note">
          You are more productive than <b>{totals.percentile}%</b>
        </span>
      </div>

      <div className="stat-grid">
        <section className="stat-card stat-overview-card">
          <header>
            <h2>Overview</h2>
          </header>
          <div className="stat-overview">
            <div className="stat-metric">
              <strong>{overview.todayCompletion}</strong>
              <span>Today&apos;s Completion</span>
            </div>
            <div className="stat-metric">
              <strong>{overview.todayPomo}</strong>
              <span>Today&apos;s Pomo</span>
            </div>
            <div className="stat-metric">
              <strong>{focusLabel(overview.todayFocusSec)}</strong>
              <span>Today&apos;s Focus</span>
            </div>
            <div className="stat-metric">
              <strong>{overview.totalCompletion}</strong>
              <span>Total Completion</span>
            </div>
            <div className="stat-metric">
              <strong>{overview.totalPomo}</strong>
              <span>Total Pomo</span>
            </div>
            <div className="stat-metric">
              <strong>{focusLabel(overview.totalFocusSec)}</strong>
              <span>Total Focus Duration</span>
            </div>
          </div>
        </section>

        <section className="stat-card stat-chart-card">
          <header>
            <h2>My Achievement Score</h2>
            <div className="stat-score">
              <b>{achievement.score}</b>
              <LevelBadge level={achievement.level} />
            </div>
          </header>
          <div className="stat-chart">
            <LineChart
              points={achievement.history}
              min={scoreMin}
              max={scoreTop}
              ticks={5}
              label="Achievement score over the last seven days"
            />
          </div>
        </section>

        <ChartCard title="Recent Completion Curve" range={range} onRange={onRange}>
          <LineChart points={series.completion} max={completionMax} ticks={4} label="Tasks completed" />
        </ChartCard>

        <ChartCard title="Recent Completion Rate Curve" range={range} onRange={onRange}>
          <LineChart points={series.rate} max={100} ticks={5} format={(value) => `${value}%`} label="Completion rate" />
        </ChartCard>

        <ChartCard title="Recent Pomo Curve" range={range} onRange={onRange}>
          <LineChart points={series.pomo} max={pomoMax} ticks={4} label="Pomodoros finished" />
        </ChartCard>

        <ChartCard title="Recent Focused Duration Curve" range={range} onRange={onRange}>
          <LineChart
            points={series.focus}
            max={focusMax}
            ticks={5}
            format={(value) => `${Math.round(value / 60)}m`}
            label="Focused duration"
          />
        </ChartCard>

        <section className="stat-card stat-habit-card">
          <header>
            <h2>Weekly Habit Status</h2>
          </header>
          <div className="stat-habits">
            {habits.map((day) => (
              <div key={day.day} className={`stat-habit${day.today ? " today" : ""}`} title={`${day.label}: ${day.done}/${day.total}`}>
                <HabitRing ratio={day.total > 0 ? day.done / day.total : 0} />
                <span>{day.label}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
