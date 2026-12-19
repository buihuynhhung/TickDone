import { Hono } from "hono";
import { db, id, tx } from "./db.js";
import { addDays, formatDay, nowStamp, parseStamp, startOfDay, startOfWeek } from "./dates.js";

const SECTIONS = ["morning", "afternoon", "evening", "other"] as const;
const MAX_NOTE = 2000;

type HabitRow = {
  id: string;
  name: string;
  section: string;
  icon: string;
  color: string;
  sort: number;
};

function lastDays(n: number, now = new Date()): string[] {
  const today = startOfDay(now);
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) days.push(formatDay(addDays(today, -i)));
  return days;
}

function prevDay(day: string): string {
  return formatDay(addDays(parseStamp(day), -1));
}

function streakEnding(doneDays: Set<string>, today: string): number {
  let cursor = doneDays.has(today) ? today : prevDay(today);
  if (!doneDays.has(cursor)) return 0;
  let count = 0;
  while (doneDays.has(cursor)) {
    count += 1;
    cursor = prevDay(cursor);
  }
  return count;
}

/** Longest run of consecutive checked-in days anywhere in the history. */
function bestStreak(days: string[]): number {
  let best = 0;
  let run = 0;
  let previous = "";
  for (const day of [...days].sort()) {
    run = previous && prevDay(day) === previous ? run + 1 : 1;
    if (run > best) best = run;
    previous = day;
  }
  return best;
}

/** "2026-11" for a date, or null when the query is not a month key. */
function monthKey(raw: string | undefined, now: Date): string | null {
  if (raw === undefined || raw === "") return formatDay(now).slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(raw)) return null;
  const [year, month] = raw.split("-").map(Number);
  if (month < 1 || month > 12 || year < 1900 || year > 2999) return null;
  return raw;
}

function monthBounds(key: string): { first: string; last: string; daysInMonth: number } {
  const [year, month] = key.split("-").map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return {
    first: `${key}-01`,
    last: `${key}-${String(lastDay).padStart(2, "0")}`,
    daysInMonth: lastDay,
  };
}

function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  let cursor = parseStamp(from);
  const end = parseStamp(to);
  while (cursor.getTime() <= end.getTime()) {
    days.push(formatDay(cursor));
    cursor = addDays(cursor, 1);
  }
  return days;
}

function cleanNote(value: unknown): string {
  return String(value ?? "").slice(0, MAX_NOTE);
}

export const habitRoutes = new Hono();

habitRoutes.get("/", (c) => {
  const raw = c.req.query("days");
  const count = raw === undefined ? 7 : Number(raw);
  if (!Number.isInteger(count) || count < 1 || count > 366) {
    return c.json({ error: "days must be an integer between 1 and 366" }, 400);
  }
  const days = lastDays(count);
  const habits = db()
    .prepare("SELECT id, name, section, icon, color, sort FROM habits WHERE archived_at IS NULL ORDER BY sort, name")
    .all() as HabitRow[];
  // The whole history is loaded at once: streak and lifetime totals need every
  // check-in, not just the visible week.
  const logs = db().prepare("SELECT habit_id, day FROM habit_logs WHERE done = 1 ORDER BY habit_id, day").all() as {
    habit_id: string;
    day: string;
  }[];
  const today = days[days.length - 1];
  const byHabit = new Map<string, string[]>();
  for (const log of logs) {
    const list = byHabit.get(log.habit_id) ?? [];
    list.push(log.day);
    byHabit.set(log.habit_id, list);
  }
  return c.json(
    habits.map((habit) => {
      const mine = byHabit.get(habit.id) ?? [];
      const done = new Set(mine);
      return {
        ...habit,
        streak: streakEnding(done, today),
        total: mine.length,
        days: days.map((day) => ({ day, done: done.has(day) })),
      };
    }),
  );
});

habitRoutes.get("/:habitId", (c) => {
  const habitId = c.req.param("habitId");
  const habit = db()
    .prepare("SELECT id, name, section, icon, color, sort FROM habits WHERE id = ? AND archived_at IS NULL")
    .get(habitId) as HabitRow | undefined;
  if (!habit) return c.json({ error: "Habit not found" }, 404);
  const key = monthKey(c.req.query("month"), new Date());
  if (!key) return c.json({ error: "month must look like 2026-11" }, 400);

  const { first, last, daysInMonth } = monthBounds(key);
  // The grid spans whole Monday-to-Sunday weeks so the neighbouring-month days
  // that pad it can show and toggle their own state.
  const from = formatDay(startOfWeek(parseStamp(first)));
  const to = formatDay(addDays(startOfWeek(parseStamp(last)), 6));
  const history = db()
    .prepare("SELECT day FROM habit_logs WHERE habit_id = ? AND done = 1 ORDER BY day")
    .all(habitId) as { day: string }[];
  const doneDays = history.map((row) => row.day);
  const doneSet = new Set(doneDays);
  const notes = new Map(
    (
      db()
        .prepare("SELECT day, note FROM habit_logs WHERE habit_id = ? AND day >= ? AND day <= ? AND note <> ''")
        .all(habitId, from, to) as { day: string; note: string }[]
    ).map((row) => [row.day, row.note]),
  );
  const today = formatDay(new Date());
  const checkins = doneDays.filter((day) => day >= first && day <= last).length;
  const thoughts = doneDays
    .filter((day) => day >= first && day <= last && notes.has(day))
    .map((day) => ({ day, note: notes.get(day) ?? "" }))
    .reverse();

  return c.json({
    ...habit,
    today,
    streak: streakEnding(doneSet, today),
    best: bestStreak(doneDays),
    total: doneDays.length,
    month: {
      key,
      from,
      to,
      daysInMonth,
      checkins,
      // The rate measures the month against all of its days, as TickTick does.
      rate: Math.round((checkins / daysInMonth) * 100),
    },
    days: daysBetween(from, to).map((day) => ({
      day,
      done: doneSet.has(day),
      note: notes.get(day) ?? "",
    })),
    thoughts,
  });
});

habitRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const name = String(body?.name ?? "").trim();
  if (!name) return c.json({ error: "Name is required" }, 400);
  const section = SECTIONS.includes(body?.section) ? body.section : "other";
  const habitId = id();
  const sortRow = db().prepare("SELECT COALESCE(MAX(sort), 0) AS sort FROM habits").get() as { sort: number };
  db()
    .prepare("INSERT INTO habits (id, name, section, icon, color, sort) VALUES (?, ?, ?, ?, ?, ?)")
    .run(habitId, name, section, String(body?.icon ?? "✓").slice(0, 8), String(body?.color ?? "#4CAF50"), sortRow.sort + 1);
  return c.json({ id: habitId }, 201);
});

habitRoutes.patch("/:habitId", async (c) => {
  const habitId = c.req.param("habitId");
  const row = db().prepare("SELECT id, name, section, icon, color FROM habits WHERE id = ?").get(habitId) as
    | { id: string; name: string; section: string; icon: string; color: string }
    | undefined;
  if (!row) return c.json({ error: "Habit not found" }, 404);
  const body = await c.req.json().catch(() => null);
  const section = body?.section === undefined ? row.section : body.section;
  if (!SECTIONS.includes(section)) return c.json({ error: "Bad section" }, 400);
  db()
    .prepare("UPDATE habits SET name = ?, section = ?, icon = ?, color = ? WHERE id = ?")
    .run(
      body?.name === undefined ? row.name : String(body.name).trim() || row.name,
      section,
      body?.icon === undefined ? row.icon : String(body.icon).slice(0, 8),
      body?.color === undefined ? row.color : String(body.color),
      habitId,
    );
  return c.json({ ok: true });
});

habitRoutes.delete("/:habitId", (c) => {
  const habitId = c.req.param("habitId");
  tx(() => {
    db().prepare("DELETE FROM habit_logs WHERE habit_id = ?").run(habitId);
    db().prepare("DELETE FROM habits WHERE id = ?").run(habitId);
  });
  return c.json({ ok: true });
});

habitRoutes.post("/:habitId/logs", async (c) => {
  const habitId = c.req.param("habitId");
  if (!db().prepare("SELECT id FROM habits WHERE id = ?").get(habitId)) return c.json({ error: "Habit not found" }, 404);
  const body = await c.req.json().catch(() => null);
  const day = String(body?.day ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || formatDay(parseStamp(day)) !== day) {
    return c.json({ error: "day must look like 2026-11-14" }, 400);
  }
  const done = body?.done !== false;
  if (!done) {
    db().prepare("DELETE FROM habit_logs WHERE habit_id = ? AND day = ?").run(habitId, day);
  } else {
    db()
      .prepare(
        "INSERT INTO habit_logs (habit_id, day, done, note) VALUES (?, ?, 1, '') ON CONFLICT(habit_id, day) DO UPDATE SET done = 1",
      )
      .run(habitId, day);
    // A check-in with no note argument keeps whatever thought was already there.
    if (body?.note !== undefined) {
      db()
        .prepare("UPDATE habit_logs SET note = ? WHERE habit_id = ? AND day = ?")
        .run(cleanNote(body.note).trim(), habitId, day);
    }
  }
  return c.json({ ok: true });
});

export const countdownRoutes = new Hono();

const COUNTDOWN_TYPES = ["holiday", "birthday", "anniversary", "countdown"] as const;
const COUNTDOWN_UNITS = ["days", "weeks", "months"] as const;
const COUNTDOWN_REPEATS = ["none", "yearly"] as const;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

type CountdownRow = {
  id: string;
  title: string;
  target_date: string;
  color: string;
  icon: string;
  note: string;
  style: string;
  image: string;
  pinned: number;
  unit: string;
  repeat: string;
  type: string;
  sort: number;
  archived_at: string | null;
};

function pick(value: unknown, allowed: readonly string[], fallback: string): string {
  return typeof value === "string" && allowed.includes(value) ? value : fallback;
}

function cleanColor(value: unknown, fallback: string): string {
  const color = String(value ?? "");
  return HEX_COLOR.test(color) ? color : fallback;
}

/** Preset paths under /countdown or a compressed upload embedded as a data URL. */
function cleanImage(value: unknown, fallback: string): string {
  const image = String(value ?? "").trim();
  if (!image) return "";
  if (/^\/countdown\/[a-z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(image)) return image;
  if (/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(image) && image.length <= 4_500_000) return image;
  return fallback;
}

/** The next time a yearly event lands on or after today. */
function nextYearly(target: Date, today: Date): Date {
  let candidate = startOfDay(new Date(today.getFullYear(), target.getMonth(), target.getDate()));
  if (candidate.getTime() < today.getTime()) {
    candidate = startOfDay(new Date(today.getFullYear() + 1, target.getMonth(), target.getDate()));
  }
  return candidate;
}

function countdownJson(row: CountdownRow, today: Date) {
  const target = startOfDay(parseStamp(row.target_date));
  const effective = row.repeat === "yearly" ? nextYearly(target, today) : target;
  const days = Math.round((effective.getTime() - today.getTime()) / 86400000);
  return {
    id: row.id,
    title: row.title,
    targetDate: row.target_date,
    color: row.color,
    icon: row.icon,
    note: row.note,
    style: row.style,
    image: row.image,
    pinned: row.pinned === 1,
    unit: row.unit,
    repeat: row.repeat,
    type: row.type,
    sort: row.sort,
    days,
    nextDate: formatDay(effective),
    archived: row.archived_at !== null,
  };
}

const COUNTDOWN_COLUMNS =
  "id, title, target_date, color, icon, note, style, image, pinned, unit, repeat, type, sort, archived_at";

countdownRoutes.get("/", (c) => {
  const archived = c.req.query("archived") === "1";
  const rows = db()
    .prepare(
      `SELECT ${COUNTDOWN_COLUMNS} FROM countdowns WHERE archived_at IS ${archived ? "NOT NULL" : "NULL"} ORDER BY target_date, sort`,
    )
    .all() as CountdownRow[];
  const today = startOfDay(new Date());
  const items = rows.map((row) => countdownJson(row, today));
  if (archived) return c.json(items);
  items.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const aPast = a.days < 0;
    const bPast = b.days < 0;
    if (aPast !== bPast) return aPast ? 1 : -1;
    if (aPast) return b.nextDate.localeCompare(a.nextDate);
    return a.nextDate.localeCompare(b.nextDate) || a.title.localeCompare(b.title);
  });
  return c.json(items);
});

countdownRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const title = String(body?.title ?? "").trim().slice(0, 200);
  const targetDate = String(body?.targetDate ?? "");
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate) || formatDay(parseStamp(targetDate)) !== targetDate) {
    return c.json({ error: "Title and a valid targetDate are required" }, 400);
  }
  const countdownId = id();
  const sortRow = db().prepare("SELECT COALESCE(MAX(sort), 0) AS sort FROM countdowns").get() as { sort: number };
  db()
    .prepare(
      "INSERT INTO countdowns (id, title, target_date, color, icon, note, style, image, pinned, unit, repeat, type, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      countdownId,
      title,
      targetDate,
      cleanColor(body?.color, "#4772FA"),
      String(body?.icon ?? "⏳").trim().slice(0, 8) || "⏳",
      String(body?.note ?? "").slice(0, 4000),
      String(body?.style ?? "plain").slice(0, 24) || "plain",
      cleanImage(body?.image, ""),
      body?.pinned ? 1 : 0,
      pick(body?.unit, COUNTDOWN_UNITS, "days"),
      pick(body?.repeat, COUNTDOWN_REPEATS, "none"),
      pick(body?.type, COUNTDOWN_TYPES, "countdown"),
      sortRow.sort + 1,
    );
  return c.json({ id: countdownId }, 201);
});

countdownRoutes.patch("/:countdownId", async (c) => {
  const countdownId = c.req.param("countdownId");
  const row = db().prepare(`SELECT ${COUNTDOWN_COLUMNS} FROM countdowns WHERE id = ?`).get(countdownId) as
    | CountdownRow
    | undefined;
  if (!row) return c.json({ error: "Countdown not found" }, 404);
  const body = await c.req.json().catch(() => null);

  const targetDate = body?.targetDate === undefined ? row.target_date : String(body.targetDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate) || formatDay(parseStamp(targetDate)) !== targetDate) {
    return c.json({ error: "Bad date" }, 400);
  }
  if (body?.unit !== undefined && !COUNTDOWN_UNITS.includes(body.unit)) return c.json({ error: "Bad unit" }, 400);
  if (body?.repeat !== undefined && !COUNTDOWN_REPEATS.includes(body.repeat)) return c.json({ error: "Bad repeat" }, 400);
  if (body?.type !== undefined && !COUNTDOWN_TYPES.includes(body.type)) return c.json({ error: "Bad type" }, 400);

  const archivedAt =
    body?.archived === undefined ? row.archived_at : body.archived ? nowStamp() : null;

  db()
    .prepare(
      "UPDATE countdowns SET title = ?, target_date = ?, color = ?, icon = ?, note = ?, style = ?, image = ?, pinned = ?, unit = ?, repeat = ?, type = ?, archived_at = ? WHERE id = ?",
    )
    .run(
      body?.title === undefined ? row.title : String(body.title).trim().slice(0, 200) || row.title,
      targetDate,
      cleanColor(body?.color, row.color),
      body?.icon === undefined ? row.icon : String(body.icon).trim().slice(0, 8) || row.icon,
      body?.note === undefined ? row.note : String(body.note).slice(0, 4000),
      body?.style === undefined ? row.style : String(body.style).slice(0, 24) || row.style,
      body?.image === undefined ? row.image : cleanImage(body.image, row.image),
      body?.pinned === undefined ? row.pinned : body.pinned ? 1 : 0,
      body?.unit === undefined ? row.unit : body.unit,
      body?.repeat === undefined ? row.repeat : body.repeat,
      body?.type === undefined ? row.type : body.type,
      archivedAt,
      countdownId,
    );
  return c.json({ ok: true });
});

countdownRoutes.delete("/:countdownId", (c) => {
  db().prepare("DELETE FROM countdowns WHERE id = ?").run(c.req.param("countdownId"));
  return c.json({ ok: true });
});
