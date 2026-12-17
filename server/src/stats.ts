import { Hono } from "hono";
import { db } from "./db.js";
import { addDays, formatDay, startOfDay, startOfWeek } from "./dates.js";

export const statsRoutes = new Hono();

type Range = "day" | "week" | "month";
type Point = { label: string; value: number; day: string };
type Segment = { label: string; value: number; color: string };

const RANGES: Range[] = ["day", "week", "month"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PRIORITY_COLORS: Record<string, string> = {
  high: "#FF5A5F",
  medium: "#F5A623",
  low: "#4772FA",
  none: "#5a5a5a",
};
const PRIORITY_LABELS: Record<string, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
  none: "None",
};

function rangeOf(raw: unknown): Range {
  return RANGES.includes(raw as Range) ? (raw as Range) : "day";
}

function anchorOf(raw: unknown): Date {
  if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    if (!Number.isNaN(date.getTime()) && date.getMonth() === m - 1 && date.getDate() === d) return date;
  }
  return startOfDay(new Date());
}

function daysBetween(start: Date, end: Date): string[] {
  const out: string[] = [];
  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) out.push(formatDay(cursor));
  return out;
}

/** Daily totals for one metric, keyed by `yyyy-mm-dd`. */
function dayMap(sql: string): Map<string, number> {
  const rows = db().prepare(sql).all() as { day: string; value: number }[];
  return new Map(rows.map((row) => [row.day, Number(row.value) || 0]));
}

function sumDays(map: Map<string, number>, days: string[]): number {
  return days.reduce((total, day) => total + (map.get(day) ?? 0), 0);
}

/**
 * Buckets behind the four Overview curves. "day" reads the last seven days,
 * "week" the last six ISO weeks and "month" the last six months, each ending
 * at the anchor the arrows in the Task tab move.
 */
function buckets(range: Range, anchor: Date): { start: Date; end: Date; label: string; current: boolean }[] {
  const list: { start: Date; end: Date; label: string; current: boolean }[] = [];
  const today = formatDay(new Date());
  if (range === "day") {
    for (let offset = 6; offset >= 0; offset -= 1) {
      const day = addDays(anchor, -offset);
      list.push({
        start: day,
        end: day,
        label: formatDay(day) === today ? "Today" : String(day.getDate()),
        current: formatDay(day) === today,
      });
    }
    return list;
  }
  if (range === "week") {
    const last = startOfWeek(anchor);
    for (let offset = 5; offset >= 0; offset -= 1) {
      const start = addDays(last, -7 * offset);
      const end = addDays(start, 6);
      list.push({
        start,
        end,
        label: `${start.getMonth() + 1}/${start.getDate()}`,
        current: offset === 0,
      });
    }
    return list;
  }
  const last = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  for (let offset = 5; offset >= 0; offset -= 1) {
    const start = new Date(last.getFullYear(), last.getMonth() - offset, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    list.push({ start, end, label: MONTHS[start.getMonth()], current: offset === 0 });
  }
  return list;
}

function seriesFor(range: Range, anchor: Date, map: Map<string, number>): Point[] {
  return buckets(range, anchor).map((bucket) => {
    const value = sumDays(map, daysBetween(bucket.start, bucket.end));
    return { label: bucket.label, value, day: formatDay(bucket.start) };
  });
}

/** Rate curve: completed / due inside each bucket, 0 when nothing was due. */
function rateSeries(range: Range, anchor: Date, completed: Map<string, number>, due: Map<string, number>): Point[] {
  return buckets(range, anchor).map((bucket) => {
    const days = daysBetween(bucket.start, bucket.end);
    const done = sumDays(completed, days);
    const planned = sumDays(due, days);
    return {
      label: bucket.label,
      value: planned > 0 ? Math.min(100, Math.round((done / planned) * 100)) : 0,
      day: formatDay(bucket.start),
    };
  });
}

function settingValue(key: string): string | null {
  const row = db().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

function joinedAt(): Date {
  const row = db()
    .prepare("SELECT MIN(created_at) AS first FROM tasks")
    .get() as { first: string | null } | undefined;
  const candidates: Date[] = [];
  if (row?.first) {
    const parsed = new Date(row.first);
    if (!Number.isNaN(parsed.getTime())) candidates.push(parsed);
  }
  const stored = settingValue("joinedAt");
  if (stored) {
    const parsed = new Date(stored);
    if (!Number.isNaN(parsed.getTime())) candidates.push(parsed);
  }
  if (candidates.length === 0) return new Date();
  return new Date(Math.min(...candidates.map((date) => date.getTime())));
}

/**
 * A local stand-in for TickTick's "more productive than N%" line: it compares
 * the user's average completions per day over the last 30 days against a fixed
 * benchmark curve. There is no user base to rank against in a local app, so the
 * curve is a constant, not a sampled population.
 */
function productivityPercentile(completedLast30: number): number {
  const perDay = completedLast30 / 30;
  const bench: [number, number][] = [
    [0, 2],
    [0.2, 18],
    [0.5, 35],
    [1, 50],
    [2, 65],
    [3, 75],
    [5, 85],
    [8, 92],
    [12, 97],
  ];
  for (let i = 1; i < bench.length; i += 1) {
    const [value, percent] = bench[i];
    if (perDay <= value) {
      const [prevValue, prevPercent] = bench[i - 1];
      const span = value - prevValue || 1;
      const share = (perDay - prevValue) / span;
      return Math.round(prevPercent + share * (percent - prevPercent));
    }
  }
  return 99;
}

function periodOf(range: Range, anchor: Date) {
  if (range === "day") {
    const prev = addDays(anchor, -1);
    return {
      start: anchor,
      end: anchor,
      previous: { start: prev, end: prev },
      label:
        formatDay(anchor) === formatDay(new Date())
          ? "Today"
          : `${MONTHS[anchor.getMonth()]} ${anchor.getDate()}${anchor.getFullYear() === new Date().getFullYear() ? "" : `, ${anchor.getFullYear()}`}`,
      hint: `${MONTHS[anchor.getMonth()]} ${anchor.getDate()}`,
    };
  }
  if (range === "week") {
    const start = startOfWeek(anchor);
    const end = addDays(start, 6);
    const prevStart = addDays(start, -7);
    return {
      start,
      end,
      previous: { start: prevStart, end: addDays(prevStart, 6) },
      label: `${MONTHS[start.getMonth()]} ${start.getDate()} – ${MONTHS[end.getMonth()]} ${end.getDate()}`,
      hint: `${MONTHS[start.getMonth()]} ${start.getDate()} – ${MONTHS[end.getMonth()]} ${end.getDate()}`,
    };
  }
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  return {
    start,
    end,
    previous: {
      start: new Date(start.getFullYear(), start.getMonth() - 1, 1),
      end: new Date(start.getFullYear(), start.getMonth(), 0),
    },
    label: `${MONTHS[start.getMonth()]} ${start.getFullYear()}`,
    hint: `${MONTHS[start.getMonth()]} ${start.getFullYear()}`,
  };
}

function countBetween(column: string, start: Date, end: Date, extra = "", extraParams: string[] = []): number {
  const row = db()
    .prepare(
      `SELECT COUNT(*) AS n FROM tasks
        WHERE deleted_at IS NULL AND ${column} IS NOT NULL
          AND substr(${column}, 1, 10) BETWEEN ? AND ? ${extra}`,
    )
    .get(formatDay(start), formatDay(end), ...extraParams) as { n: number };
  return row.n;
}

function segmentsByList(start: Date, end: Date): Segment[] {
  const rows = db()
    .prepare(
      `SELECT l.name AS label, l.color AS color, COUNT(*) AS value
         FROM tasks t JOIN lists l ON l.id = t.list_id
        WHERE t.deleted_at IS NULL AND t.completed_at IS NOT NULL
          AND substr(t.completed_at, 1, 10) BETWEEN ? AND ?
        GROUP BY l.id ORDER BY value DESC LIMIT 6`,
    )
    .all(formatDay(start), formatDay(end)) as Segment[];
  return rows.map((row) => ({ ...row, value: Number(row.value) }));
}

function segmentsByPriority(start: Date, end: Date): Segment[] {
  const rows = db()
    .prepare(
      `SELECT priority AS label, COUNT(*) AS value FROM tasks
        WHERE deleted_at IS NULL AND completed_at IS NOT NULL
          AND substr(completed_at, 1, 10) BETWEEN ? AND ?
        GROUP BY priority ORDER BY value DESC`,
    )
    .all(formatDay(start), formatDay(end)) as { label: string; value: number }[];
  return rows.map((row) => ({
    label: PRIORITY_LABELS[row.label] ?? row.label,
    value: Number(row.value),
    color: PRIORITY_COLORS[row.label] ?? "#5a5a5a",
  }));
}

function segmentsByTag(start: Date, end: Date): Segment[] {
  const rows = db()
    .prepare(
      `SELECT g.name AS label, g.color AS color, COUNT(*) AS value
         FROM tasks t JOIN task_tags tt ON tt.task_id = t.id JOIN tags g ON g.id = tt.tag_id
        WHERE t.deleted_at IS NULL AND t.completed_at IS NOT NULL
          AND substr(t.completed_at, 1, 10) BETWEEN ? AND ?
        GROUP BY g.id ORDER BY value DESC LIMIT 6`,
    )
    .all(formatDay(start), formatDay(end)) as Segment[];
  return rows.map((row) => ({ ...row, value: Number(row.value) }));
}

function focusByList(start: Date, end: Date): Segment[] {
  const rows = db()
    .prepare(
      `SELECT COALESCE(l.name, 'No list') AS label, COALESCE(l.color, '#5a5a5a') AS color,
              COALESCE(SUM(f.duration_sec), 0) AS value
         FROM focus_sessions f
         LEFT JOIN tasks t ON t.id = f.task_id AND t.deleted_at IS NULL
         LEFT JOIN lists l ON l.id = t.list_id
        WHERE f.ended_at IS NOT NULL AND f.duration_sec > 0
          AND substr(f.started_at, 1, 10) BETWEEN ? AND ?
        GROUP BY l.id ORDER BY value DESC`,
    )
    .all(formatDay(start), formatDay(end)) as Segment[];
  return rows.map((row) => ({ ...row, value: Number(row.value) }));
}

function focusRecords(start: Date, end: Date) {
  const rows = db()
    .prepare(
      `SELECT f.id, f.started_at, f.ended_at, f.duration_sec, f.mode,
              t.title AS title, l.name AS list_name, l.color AS list_color
         FROM focus_sessions f
         LEFT JOIN tasks t ON t.id = f.task_id AND t.deleted_at IS NULL
         LEFT JOIN lists l ON l.id = t.list_id
        WHERE f.ended_at IS NOT NULL AND f.duration_sec > 0
          AND substr(f.started_at, 1, 10) BETWEEN ? AND ?
        ORDER BY f.started_at DESC LIMIT 8`,
    )
    .all(formatDay(start), formatDay(end)) as {
    id: string;
    started_at: string;
    ended_at: string;
    duration_sec: number;
    mode: string;
    title: string | null;
    list_name: string | null;
    list_color: string | null;
  }[];
  return rows.map((row) => ({
    id: row.id,
    day: row.started_at.slice(0, 10),
    startedAt: row.started_at,
    endedAt: row.ended_at,
    sec: row.duration_sec,
    title: row.title ?? (row.mode === "pomodoro" ? "Pomo" : "Stopwatch"),
    color: row.list_color ?? "#4772FA",
  }));
}

function focusTimeline(anchor: Date) {
  const from = startOfWeek(anchor);
  const to = addDays(from, 6);
  const rows = db()
    .prepare(
      `SELECT substr(started_at, 1, 10) AS day, CAST(substr(started_at, 12, 2) AS INTEGER) AS hour,
              COALESCE(SUM(duration_sec), 0) AS sec
         FROM focus_sessions
        WHERE ended_at IS NOT NULL AND duration_sec > 0
          AND substr(started_at, 1, 10) BETWEEN ? AND ?
        GROUP BY day, hour`,
    )
    .all(formatDay(from), formatDay(to)) as { day: string; hour: number; sec: number }[];
  return { from: formatDay(from), rows: rows.map((row) => ({ ...row, sec: Number(row.sec) })) };
}

function habitWeek(anchor: Date) {
  const start = startOfWeek(anchor);
  const total = (
    db().prepare("SELECT COUNT(*) AS n FROM habits WHERE archived_at IS NULL").get() as { n: number }
  ).n;
  const rows = db()
    .prepare(
      `SELECT day, COUNT(*) AS n FROM habit_logs
        WHERE done = 1 AND day BETWEEN ? AND ? GROUP BY day`,
    )
    .all(formatDay(start), formatDay(addDays(start, 6))) as { day: string; n: number }[];
  const byDay = new Map(rows.map((row) => [row.day, row.n]));
  return daysBetween(start, addDays(start, 6)).map((day) => ({
    day,
    label: WEEKDAYS[new Date(`${day}T00:00`).getDay()],
    done: byDay.get(day) ?? 0,
    total,
    today: day === formatDay(new Date()),
  }));
}

function scoreOn(day: string): number {
  const completed = (
    db()
      .prepare(
        "SELECT COUNT(*) AS n FROM tasks WHERE deleted_at IS NULL AND completed_at IS NOT NULL AND substr(completed_at, 1, 10) = ?",
      )
      .get(day) as { n: number }
  ).n;
  const pomo = (
    db()
      .prepare(
        "SELECT COUNT(*) AS n FROM focus_sessions WHERE ended_at IS NOT NULL AND mode = 'pomodoro' AND substr(started_at, 1, 10) = ?",
      )
      .get(day) as { n: number }
  ).n;
  const focus = (
    db()
      .prepare(
        "SELECT COALESCE(SUM(duration_sec), 0) AS sec FROM focus_sessions WHERE ended_at IS NOT NULL AND substr(started_at, 1, 10) = ?",
      )
      .get(day) as { sec: number }
  ).sec;
  const habits = (db().prepare("SELECT COUNT(*) AS n FROM habit_logs WHERE done = 1 AND day = ?").get(day) as { n: number })
    .n;
  return completed * 3 + pomo * 2 + Math.floor(focus / 600) + habits;
}

statsRoutes.get("/", (c) => {
  const range = rangeOf(c.req.query("range"));
  const anchor = anchorOf(c.req.query("anchor"));
  const today = formatDay(new Date());

  const completedByDay = dayMap(
    "SELECT substr(completed_at, 1, 10) AS day, COUNT(*) AS value FROM tasks WHERE deleted_at IS NULL AND completed_at IS NOT NULL GROUP BY day",
  );
  const dueByDay = dayMap(
    "SELECT substr(start_at, 1, 10) AS day, COUNT(*) AS value FROM tasks WHERE deleted_at IS NULL AND start_at IS NOT NULL GROUP BY day",
  );
  const pomoByDay = dayMap(
    "SELECT substr(started_at, 1, 10) AS day, COUNT(*) AS value FROM focus_sessions WHERE ended_at IS NOT NULL AND mode = 'pomodoro' GROUP BY day",
  );
  const focusByDay = dayMap(
    "SELECT substr(started_at, 1, 10) AS day, COALESCE(SUM(duration_sec), 0) AS value FROM focus_sessions WHERE ended_at IS NOT NULL GROUP BY day",
  );

  const taskRows = db()
    .prepare(
      `SELECT COUNT(*) AS tasks,
              COUNT(CASE WHEN completed_at IS NOT NULL THEN 1 END) AS completed
         FROM tasks WHERE deleted_at IS NULL`,
    )
    .get() as { tasks: number; completed: number };
  const lists = (
    db().prepare("SELECT COUNT(*) AS n FROM lists WHERE archived_at IS NULL AND type = 'task'").get() as { n: number }
  ).n;
  const firstDay = joinedAt();
  const days = Math.max(1, Math.floor((startOfDay(new Date()).getTime() - startOfDay(firstDay).getTime()) / 86_400_000) + 1);
  const last30 = daysBetween(addDays(startOfDay(new Date()), -29), startOfDay(new Date()));
  const completedLast30 = sumDays(completedByDay, last30);

  const todaySec = (focusByDay.get(today) ?? 0) as number;
  const todayPomo = pomoByDay.get(today) ?? 0;
  const yesterday = formatDay(addDays(startOfDay(new Date()), -1));
  const yesterdaySec = focusByDay.get(yesterday) ?? 0;
  const yesterdayPomo = pomoByDay.get(yesterday) ?? 0;
  const totalFocus = [...focusByDay.values()].reduce((sum, value) => sum + value, 0);
  const totalPomo = [...pomoByDay.values()].reduce((sum, value) => sum + value, 0);

  const period = periodOf(range, anchor);
  const completed = countBetween("completed_at", period.start, period.end);
  const completedPrev = countBetween("completed_at", period.previous.start, period.previous.end);
  const due = countBetween("start_at", period.start, period.end);
  const overdue = countBetween("start_at", period.start, period.end, "AND completed_at IS NULL AND substr(start_at,1,10) < ?", [today]);
  const open = countBetween("start_at", period.start, period.end, "AND completed_at IS NULL AND substr(start_at,1,10) >= ?", [today]);
  const stillOpen = countBetween("start_at", period.start, period.end, "AND completed_at IS NULL");
  const stillOpenPrev = countBetween("start_at", period.previous.start, period.previous.end, "AND completed_at IS NULL");
  // A task can be finished after its due day, so "completed / due" can pass 100%.
  // The rate is measured against everything that touched the period instead.
  const touched = completed + stillOpen;
  const touchedPrev = completedPrev + stillOpenPrev;
  const rate = touched > 0 ? Math.min(100, Math.round((completed / touched) * 100)) : 0;
  const ratePrev = touchedPrev > 0 ? Math.min(100, Math.round((completedPrev / touchedPrev) * 100)) : 0;

  const distribution: Segment[] = [
    { label: "Completed", value: completed, color: "#4772FA" },
    { label: "Overdue", value: overdue, color: "#FF5A5F" },
    { label: "In progress", value: open, color: "#5c5c5c" },
  ].filter((segment) => segment.value > 0);

  const weekStart = startOfWeek(anchor);
  const trendDays = daysBetween(weekStart, addDays(weekStart, 6));
  const timeline = focusTimeline(anchor);

  const scoreDays = daysBetween(addDays(startOfDay(new Date()), -6), startOfDay(new Date()));
  const scoreHistory: Point[] = scoreDays.map((day) => {
    const date = new Date(`${day}T00:00`);
    return { label: date.getDate() === new Date().getDate() ? "Today" : String(date.getDate()), value: scoreOn(day), day };
  });
  const score = scoreHistory.reduce((total, point) => total + point.value, 0);

  const startsAt = (
    db().prepare("SELECT MIN(started_at) AS first FROM focus_sessions").get() as { first: string | null }
  ).first;

  return c.json({
    range,
    anchor: formatDay(anchor),
    today,
    totals: {
      tasks: taskRows.tasks,
      completed: taskRows.completed,
      lists,
      days,
      percentile: productivityPercentile(completedLast30),
      since: formatDay(firstDay),
    },
    overview: {
      todayCompletion: completedByDay.get(today) ?? 0,
      todayPomo,
      todayFocusSec: todaySec,
      totalCompletion: taskRows.completed,
      totalPomo,
      totalFocusSec: totalFocus,
      firstSessionAt: startsAt,
    },
    series: {
      completion: seriesFor(range, anchor, completedByDay),
      rate: rateSeries(range, anchor, completedByDay, dueByDay),
      pomo: seriesFor(range, anchor, pomoByDay),
      focus: seriesFor(range, anchor, focusByDay),
    },
    habits: habitWeek(new Date()),
    achievement: {
      score,
      level: Math.max(1, Math.floor(score / 300) + 1),
      history: scoreHistory,
    },
    task: {
      rangeLabel: period.label,
      hint: period.hint,
      anchor: formatDay(period.start),
      completed,
      completedPrev,
      rate,
      ratePrev,
      due,
      distribution,
      groups: {
        list: segmentsByList(period.start, period.end),
        priority: segmentsByPriority(period.start, period.end),
        tag: segmentsByTag(period.start, period.end),
      },
    },
    focus: {
      todayPomo,
      todayFocusSec: todaySec,
      todayPomoPrev: yesterdayPomo,
      todayFocusPrevSec: yesterdaySec,
      totalPomo,
      totalFocusSec: totalFocus,
      details: focusByList(period.start, period.end),
      records: focusRecords(period.start, period.end),
      trend: trendDays.map((day) => {
        const date = new Date(`${day}T00:00`);
        return {
          label: WEEKDAYS[date.getDay()],
          value: focusByDay.get(day) ?? 0,
          day,
        };
      }),
      timeline: timeline.rows,
      timelineFrom: timeline.from,
      weekLabel:
        formatDay(startOfWeek(anchor)) === formatDay(startOfWeek(new Date()))
          ? "This Week"
          : `${MONTHS[startOfWeek(anchor).getMonth()]} ${startOfWeek(anchor).getDate()} – ${MONTHS[addDays(startOfWeek(anchor), 6).getMonth()]} ${addDays(startOfWeek(anchor), 6).getDate()}`,
      averageSec: Math.round(sumDays(focusByDay, trendDays) / 7),
    },
  });
});
