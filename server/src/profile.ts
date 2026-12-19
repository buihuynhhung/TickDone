import { Hono } from "hono";
import { db } from "./db.js";
import { formatDay } from "./dates.js";

export const profileRoutes = new Hono();

const MAX_NAME = 60;
const MAX_EMAIL = 120;
const MAX_AVATAR = 400_000;
const ACCENT = /^#[0-9a-f]{6}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ensure(key: string, value: string): string {
  const row = db().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  if (row) return row.value;
  db().prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run(key, value);
  return value;
}

function set(key: string, value: string): void {
  db()
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, value);
}

function read(): Record<string, string> {
  const rows = db().prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

/** Boots the single local profile row set the first time it is asked for. */
function seed(): void {
  const raw = (process.env.USERNAME ?? process.env.USER ?? "You").replace(/[._-]+/g, " ").trim() || "You";
  const fallbackName = raw.replace(/\b[a-z]/g, (letter) => letter.toUpperCase()).slice(0, MAX_NAME);
  ensure("name", fallbackName);
  ensure("email", "");
  ensure("avatar", "");
  ensure("emoji", "");
  ensure("accent", "#5b7cfa");
  ensure("reduceMotion", "0");
  ensure("joinedAt", new Date().toISOString());
}

function payload() {
  seed();
  const values = read();
  const earliest = db().prepare("SELECT MIN(created_at) AS first FROM tasks").get() as { first: string | null } | undefined;
  const stored = values.joinedAt ? new Date(values.joinedAt) : null;
  const firstTask = earliest?.first ? new Date(earliest.first) : null;
  const joined = stored && firstTask ? new Date(Math.min(stored.getTime(), firstTask.getTime())) : stored ?? firstTask;
  const counts = db()
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL) AS tasks,
         (SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND completed_at IS NOT NULL) AS completed,
         (SELECT COUNT(*) FROM lists WHERE archived_at IS NULL AND type = 'task') AS lists,
         (SELECT COUNT(*) FROM habits WHERE archived_at IS NULL) AS habits,
         (SELECT COUNT(*) FROM notes) AS notes,
         (SELECT COUNT(*) FROM countdowns WHERE archived_at IS NULL) AS countdowns,
         (SELECT COALESCE(SUM(duration_sec), 0) FROM focus_sessions WHERE ended_at IS NOT NULL) AS focusSec`,
    )
    .get() as {
    tasks: number;
    completed: number;
    lists: number;
    habits: number;
    notes: number;
    countdowns: number;
    focusSec: number;
  };
  return {
    name: values.name ?? "",
    email: values.email ?? "",
    avatar: values.avatar ?? "",
    emoji: values.emoji ?? "",
    accent: values.accent ?? "#5b7cfa",
    reduceMotion: values.reduceMotion === "1",
    joinedAt: (joined ?? new Date()).toISOString(),
    counts,
  };
}

profileRoutes.get("/", (c) => c.json(payload()));

profileRoutes.patch("/", async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return c.json({ error: "Nothing to update" }, 400);

  if ("name" in body) {
    const name = typeof body.name === "string" ? body.name.trim().slice(0, MAX_NAME) : "";
    if (!name) return c.json({ error: "Name cannot be empty" }, 400);
    set("name", name);
  }
  if ("email" in body) {
    const email = typeof body.email === "string" ? body.email.trim().slice(0, MAX_EMAIL) : "";
    if (email && !EMAIL.test(email)) return c.json({ error: "That email address looks wrong" }, 400);
    set("email", email);
  }
  if ("avatar" in body) {
    const avatar = typeof body.avatar === "string" ? body.avatar : "";
    if (avatar && (!/^data:image\/(png|jpeg|webp);base64,/.test(avatar) || avatar.length > MAX_AVATAR)) {
      return c.json({ error: "Avatar must be a small PNG, JPEG or WebP image" }, 400);
    }
    set("avatar", avatar);
  }
  if ("emoji" in body) {
    const emoji = typeof body.emoji === "string" ? body.emoji.trim().slice(0, 8) : "";
    set("emoji", emoji);
  }
  if ("accent" in body) {
    const accent = typeof body.accent === "string" ? body.accent.trim() : "";
    if (!ACCENT.test(accent)) return c.json({ error: "Accent must be a hex colour" }, 400);
    set("accent", accent);
  }
  if ("reduceMotion" in body) {
    set("reduceMotion", body.reduceMotion ? "1" : "0");
  }
  return c.json(payload());
});

/** One JSON file holding every table, for the "Export backup" row in the user page. */
profileRoutes.get("/export", (c) => {
  const tables = [
    "lists",
    "tags",
    "tasks",
    "task_tags",
    "task_reminders",
    "notes",
    "kanban_columns",
    "filters",
    "habits",
    "habit_logs",
    "countdowns",
    "focus_sessions",
    "calendars",
    "settings",
  ];
  // A subscribed calendar's address is a bearer secret (Google "secret address")
  // and its cached body holds the private events. Leave both out unless asked.
  const withSecrets = c.req.query("secrets") === "1";
  const data: Record<string, unknown> = {};
  for (const table of tables) {
    const rows = db().prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[];
    data[table] =
      table === "calendars" && !withSecrets ? rows.map((row) => ({ ...row, url: "", body: null })) : rows;
  }
  const stamp = formatDay(new Date());
  c.header("Content-Disposition", `attachment; filename="tickdone-backup-${stamp}.json"`);
  return c.json({
    app: "TickDone",
    version: 1,
    exportedAt: new Date().toISOString(),
    calendarSecrets: withSecrets,
    data,
  });
});
