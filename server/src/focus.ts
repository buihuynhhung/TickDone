import { Hono } from "hono";
import { db, id } from "./db.js";
import { formatDay, nowStamp } from "./dates.js";

export const focusRoutes = new Hono();

const MAX_NOTE = 4000;
const MAX_SEC = 24 * 60 * 60;

type SessionRow = {
  id: string;
  mode: string;
  started_at: string;
  ended_at: string | null;
  duration_sec: number;
  task_id: string | null;
  note: string | null;
  task_title: string | null;
  task_list_name: string | null;
  task_list_emoji: string | null;
  task_list_color: string | null;
};

const SESSION_SELECT = `SELECT f.id, f.mode, f.started_at, f.ended_at, f.duration_sec, f.task_id, f.note,
       t.title AS task_title, l.name AS task_list_name, l.emoji AS task_list_emoji, l.color AS task_list_color
  FROM focus_sessions f
  LEFT JOIN tasks t ON t.id = f.task_id AND t.deleted_at IS NULL
  LEFT JOIN lists l ON l.id = t.list_id`;

function serialize(row: SessionRow) {
  return {
    id: row.id,
    mode: row.mode,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    durationSec: row.duration_sec,
    taskId: row.task_id,
    note: row.note ?? "",
    task:
      row.task_id && row.task_title
        ? {
            id: row.task_id,
            title: row.task_title,
            listName: row.task_list_name ?? "",
            listEmoji: row.task_list_emoji ?? "",
            listColor: row.task_list_color ?? "#5b7cfa",
          }
        : null,
  };
}

function sessionsWhere(where: string, ...params: string[]): SessionRow[] {
  return db().prepare(`${SESSION_SELECT} ${where}`).all(...params) as SessionRow[];
}

function one(sessionId: string): SessionRow | undefined {
  return db().prepare(`${SESSION_SELECT} WHERE f.id = ?`).get(sessionId) as SessionRow | undefined;
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

function dayBefore(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return formatDay(date);
}

/**
 * Consecutive days that hold at least one finished session. A day counts as
 * today when it already has focus time; otherwise the streak is anchored at
 * yesterday so it does not read 0 before the first pomo of the day.
 */
function streakDays(): number {
  const rows = db()
    .prepare(
      "SELECT DISTINCT substr(started_at, 1, 10) AS day FROM focus_sessions WHERE ended_at IS NOT NULL AND duration_sec > 0",
    )
    .all() as { day: string }[];
  const days = new Set(rows.map((row) => row.day));
  const cursor = new Date();
  if (!days.has(formatDay(cursor))) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (days.has(formatDay(cursor))) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

focusRoutes.get("/", (c) => {
  const today = formatDay(new Date());
  const sessions = sessionsWhere("ORDER BY f.started_at DESC LIMIT 50");
  const todaySessions = sessionsWhere("WHERE substr(f.started_at, 1, 10) = ? ORDER BY f.started_at", today);
  const totals = db()
    .prepare(
      `SELECT
         COUNT(CASE WHEN ended_at IS NOT NULL AND duration_sec > 0 AND mode = 'pomodoro' THEN 1 END) AS totalCount,
         COALESCE(SUM(CASE WHEN ended_at IS NOT NULL THEN duration_sec ELSE 0 END), 0) AS totalSec,
         COUNT(CASE WHEN ended_at IS NOT NULL AND duration_sec > 0 AND mode = 'pomodoro' AND substr(started_at, 1, 10) = ? THEN 1 END) AS todayCount,
         COALESCE(SUM(CASE WHEN ended_at IS NOT NULL AND substr(started_at, 1, 10) = ? THEN duration_sec ELSE 0 END), 0) AS todaySec,
         COALESCE(SUM(CASE WHEN ended_at IS NOT NULL AND substr(started_at, 1, 10) >= ? THEN duration_sec ELSE 0 END), 0) AS weekSec
       FROM focus_sessions`,
    )
    .get(today, today, dayBefore(6)) as {
    totalCount: number;
    totalSec: number;
    todayCount: number;
    todaySec: number;
    weekSec: number;
  };
  return c.json({
    sessions: sessions.map(serialize),
    todaySessions: todaySessions.map(serialize),
    todayCount: totals.todayCount,
    todaySec: totals.todaySec,
    totalCount: totals.totalCount,
    totalSec: totals.totalSec,
    weekSec: totals.weekSec,
    streak: streakDays(),
  });
});

/**
 * Daily buckets for the statistics dialog. Missing days are filled with zeros
 * so the chart keeps an even time axis instead of collapsing empty days.
 */
focusRoutes.get("/stats", (c) => {
  const days = clampInt(c.req.query("days"), 14, 1, 365);
  const since = `${dayBefore(days - 1)}T00:00`;
  const rows = db()
    .prepare(
      `SELECT substr(started_at, 1, 10) AS day,
              COUNT(CASE WHEN mode = 'pomodoro' THEN 1 END) AS pomo,
              COALESCE(SUM(duration_sec), 0) AS sec
         FROM focus_sessions
        WHERE ended_at IS NOT NULL AND duration_sec > 0 AND started_at >= ?
        GROUP BY day`,
    )
    .all(since) as { day: string; pomo: number; sec: number }[];
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const series: { day: string; sec: number; pomo: number }[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = dayBefore(offset);
    const row = byDay.get(day);
    series.push({ day, sec: row?.sec ?? 0, pomo: row?.pomo ?? 0 });
  }
  return c.json({
    days: series,
    totalSec: series.reduce((sum, item) => sum + item.sec, 0),
    totalPomo: series.reduce((sum, item) => sum + item.pomo, 0),
  });
});

focusRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const mode = body?.mode === "stopwatch" ? "stopwatch" : "pomodoro";
  const requestedTask = typeof body?.taskId === "string" && body.taskId ? body.taskId : null;
  const note = typeof body?.note === "string" ? body.note.slice(0, MAX_NOTE) : "";
  // An unknown or trashed task must not survive on the session row.
  const task = requestedTask
    ? (db().prepare("SELECT id FROM tasks WHERE id = ? AND deleted_at IS NULL").get(requestedTask) as
        | { id: string }
        | undefined)
    : undefined;
  const sessionId = id();
  const started = nowStamp();
  db()
    .prepare("INSERT INTO focus_sessions (id, mode, started_at, duration_sec, task_id, note) VALUES (?, ?, ?, 0, ?, ?)")
    .run(sessionId, mode, started, task ? requestedTask : null, note);
  return c.json({ id: sessionId, mode, startedAt: started }, 201);
});

focusRoutes.post("/:sessionId/stop", async (c) => {
  const sessionId = c.req.param("sessionId");
  const row = db().prepare("SELECT id, ended_at, duration_sec FROM focus_sessions WHERE id = ?").get(sessionId) as
    | { id: string; ended_at: string | null; duration_sec: number }
    | undefined;
  if (!row) return c.json({ error: "Session not found" }, 404);
  // A second stop (double click, retry) must not move ended_at or overwrite the
  // banked duration. Use PATCH durationSec to correct a closed session.
  if (row.ended_at) return c.json({ ok: true, durationSec: row.duration_sec });
  const body = await c.req.json().catch(() => ({}));
  const duration = clampInt(body?.durationSec, 0, 0, MAX_SEC);
  // Two stops can both pass the check above while their bodies are read; only
  // the first one to reach the database closes the session.
  const closed = db()
    .prepare("UPDATE focus_sessions SET ended_at = ?, duration_sec = ? WHERE id = ? AND ended_at IS NULL")
    .run(nowStamp(), duration, sessionId);
  if (Number(closed.changes) === 0) {
    const banked = db().prepare("SELECT duration_sec FROM focus_sessions WHERE id = ?").get(sessionId) as
      | { duration_sec: number }
      | undefined;
    return c.json({ ok: true, durationSec: banked?.duration_sec ?? duration });
  }
  return c.json({ ok: true, durationSec: duration });
});

focusRoutes.patch("/:sessionId", async (c) => {
  const sessionId = c.req.param("sessionId");
  const current = db().prepare("SELECT id FROM focus_sessions WHERE id = ?").get(sessionId);
  if (!current) return c.json({ error: "Session not found" }, 404);
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return c.json({ error: "Nothing to update" }, 400);

  const sets: string[] = [];
  const values: (string | number | null)[] = [];
  if (typeof body.note === "string") {
    sets.push("note = ?");
    values.push(body.note.slice(0, MAX_NOTE));
  }
  if ("taskId" in body) {
    const wanted = typeof body.taskId === "string" && body.taskId ? body.taskId : null;
    const task = wanted
      ? db().prepare("SELECT id FROM tasks WHERE id = ? AND deleted_at IS NULL").get(wanted)
      : undefined;
    sets.push("task_id = ?");
    values.push(task ? wanted : null);
  }
  if (body.durationSec !== undefined) {
    sets.push("duration_sec = ?");
    values.push(clampInt(body.durationSec, 0, 0, MAX_SEC));
  }
  if (sets.length === 0) return c.json({ error: "Nothing to update" }, 400);
  db()
    .prepare(`UPDATE focus_sessions SET ${sets.join(", ")} WHERE id = ?`)
    .run(...values, sessionId);
  const row = one(sessionId);
  return c.json(row ? serialize(row) : { ok: true });
});

focusRoutes.delete("/:sessionId", (c) => {
  const sessionId = c.req.param("sessionId");
  const result = db().prepare("DELETE FROM focus_sessions WHERE id = ?").run(sessionId);
  if (result.changes === 0) return c.json({ error: "Session not found" }, 404);
  return c.json({ ok: true });
});
