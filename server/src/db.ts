import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { isStamp, offsetStamp } from "./dates.js";
import { backfillTaskColumns, seedColumns } from "./columns.js";
import { splitLeadingEmoji } from "./emoji.js";
import { parseRepeat, type RepeatRule } from "./repeat.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const defaultDbPath = path.join(root, "data", "tickdone.db");

/** Resolution happens per call so tests can point TICKDONE_DB at a scratch file. */
export function dbFile(): string {
  const override = process.env.TICKDONE_DB?.trim();
  return override ? path.resolve(override) : defaultDbPath;
}

export type Priority = "none" | "low" | "medium" | "high";

export type Tag = { id: string; name: string; color: string };

export type TaskReminder = {
  id: string;
  offsetMin: number | null;
  at: string | null;
  dueAt: string | null;
  firedAt: string | null;
  missedAt: string | null;
  sort: number;
};

export type TaskRow = {
  id: string;
  title: string;
  notes: string;
  listId: string;
  columnId: string | null;
  listName: string;
  listEmoji: string;
  listColor: string;
  listInbox: boolean;
  priority: Priority;
  startAt: string | null;
  endAt: string | null;
  allDay: boolean;
  completedAt: string | null;
  deletedAt: string | null;
  sort: number;
  tags: Tag[];
  parentId: string | null;
  repeat: RepeatRule | null;
  repeatUntil: string | null;
  repeatLeft: number | null;
  remindAt: string | null;
  reminders: TaskReminder[];
  spawnedAt: string | null;
};

let database: DatabaseSync | null = null;

export function db(): DatabaseSync {
  if (database) return database;
  const file = dbFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const conn = new DatabaseSync(file);
  conn.exec("PRAGMA foreign_keys = ON;");
  // The app and the MCP server are separate processes. WAL lets one write while
  // the other reads; busy_timeout waits out a short lock instead of failing.
  conn.exec("PRAGMA busy_timeout = 5000;");
  conn.prepare("PRAGMA journal_mode = WAL").get();
  conn.exec(`
    CREATE TABLE IF NOT EXISTS lists (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      emoji TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#4772FA',
      sort INTEGER NOT NULL DEFAULT 0,
      type TEXT NOT NULL DEFAULT 'task',
      archived_at TEXT,
      is_inbox INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      color TEXT NOT NULL DEFAULT '#4CAF50'
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      list_id TEXT NOT NULL,
      column_id TEXT,
      priority TEXT NOT NULL DEFAULT 'none',
      start_at TEXT,
      end_at TEXT,
      all_day INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      deleted_at TEXT,
      sort INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS task_tags (
      task_id TEXT NOT NULL,
      tag_id TEXT NOT NULL,
      PRIMARY KEY (task_id, tag_id)
    );
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      list_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '',
      pinned INTEGER NOT NULL DEFAULT 0,
      sort INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS notes_list ON notes(list_id);
    CREATE TABLE IF NOT EXISTS task_reminders (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      offset_min INTEGER,
      at TEXT,
      fired_at TEXT,
      missed_at TEXT,
      sort INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS task_reminders_task ON task_reminders(task_id);
    CREATE TABLE IF NOT EXISTS kanban_columns (
      id TEXT PRIMARY KEY,
      list_id TEXT NOT NULL,
      name TEXT NOT NULL,
      sort INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS kanban_columns_list ON kanban_columns(list_id);
    CREATE TABLE IF NOT EXISTS filters (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      query_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS habits (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      section TEXT NOT NULL DEFAULT 'other',
      icon TEXT NOT NULL DEFAULT '✓',
      color TEXT NOT NULL DEFAULT '#4CAF50',
      sort INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT
    );
    CREATE TABLE IF NOT EXISTS habit_logs (
      habit_id TEXT NOT NULL,
      day TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (habit_id, day)
    );
    CREATE TABLE IF NOT EXISTS countdowns (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      target_date TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#4772FA',
      icon TEXT NOT NULL DEFAULT '⏳',
      note TEXT NOT NULL DEFAULT '',
      style TEXT NOT NULL DEFAULT 'plain',
      image TEXT NOT NULL DEFAULT '',
      pinned INTEGER NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'days',
      repeat TEXT NOT NULL DEFAULT 'none',
      type TEXT NOT NULL DEFAULT 'countdown',
      sort INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT
    );
    CREATE TABLE IF NOT EXISTS focus_sessions (
      id TEXT PRIMARY KEY,
      mode TEXT NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      duration_sec INTEGER NOT NULL DEFAULT 0,
      task_id TEXT,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS calendars (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#5b7cfa',
      visible INTEGER NOT NULL DEFAULT 1,
      sort INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      fetched_at TEXT,
      fetch_error TEXT,
      body TEXT
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  // Lists created before the note feature are task lists.
  const listCols = conn.prepare("PRAGMA table_info(lists)").all() as { name: string }[];
  if (!listCols.some((col) => col.name === "type")) {
    conn.exec("ALTER TABLE lists ADD COLUMN type TEXT NOT NULL DEFAULT 'task'");
  }
  const taskCols = conn.prepare("PRAGMA table_info(tasks)").all() as { name: string }[];
  const names = new Set(taskCols.map((col) => col.name));
  if (!names.has("parent_id")) conn.exec("ALTER TABLE tasks ADD COLUMN parent_id TEXT");
  if (!names.has("column_id")) conn.exec("ALTER TABLE tasks ADD COLUMN column_id TEXT");
  if (!names.has("repeat")) conn.exec("ALTER TABLE tasks ADD COLUMN repeat TEXT");
  if (!names.has("repeat_until")) conn.exec("ALTER TABLE tasks ADD COLUMN repeat_until TEXT");
  if (!names.has("repeat_left")) conn.exec("ALTER TABLE tasks ADD COLUMN repeat_left INTEGER");
  if (!names.has("spawned_at")) conn.exec("ALTER TABLE tasks ADD COLUMN spawned_at TEXT");
  const focusCols = conn.prepare("PRAGMA table_info(focus_sessions)").all() as { name: string }[];
  if (!focusCols.some((col) => col.name === "note")) {
    conn.exec("ALTER TABLE focus_sessions ADD COLUMN note TEXT NOT NULL DEFAULT ''");
  }
  const habitLogCols = conn.prepare("PRAGMA table_info(habit_logs)").all() as { name: string }[];
  if (!habitLogCols.some((col) => col.name === "note")) {
    conn.exec("ALTER TABLE habit_logs ADD COLUMN note TEXT NOT NULL DEFAULT ''");
  }
  const countdownCols = conn.prepare("PRAGMA table_info(countdowns)").all() as { name: string }[];
  const countdownNames = new Set(countdownCols.map((col) => col.name));
  if (!countdownNames.has("icon")) conn.exec("ALTER TABLE countdowns ADD COLUMN icon TEXT NOT NULL DEFAULT '⏳'");
  if (!countdownNames.has("note")) conn.exec("ALTER TABLE countdowns ADD COLUMN note TEXT NOT NULL DEFAULT ''");
  if (!countdownNames.has("style")) conn.exec("ALTER TABLE countdowns ADD COLUMN style TEXT NOT NULL DEFAULT 'plain'");
  if (!countdownNames.has("image")) conn.exec("ALTER TABLE countdowns ADD COLUMN image TEXT NOT NULL DEFAULT ''");
  if (!countdownNames.has("pinned")) conn.exec("ALTER TABLE countdowns ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0");
  if (!countdownNames.has("unit")) conn.exec("ALTER TABLE countdowns ADD COLUMN unit TEXT NOT NULL DEFAULT 'days'");
  if (!countdownNames.has("repeat")) conn.exec("ALTER TABLE countdowns ADD COLUMN repeat TEXT NOT NULL DEFAULT 'none'");
  if (!countdownNames.has("type")) conn.exec("ALTER TABLE countdowns ADD COLUMN type TEXT NOT NULL DEFAULT 'countdown'");
  if (!countdownNames.has("archived_at")) conn.exec("ALTER TABLE countdowns ADD COLUMN archived_at TEXT");
  migrateReminders(conn, names.has("remind_at"));
  // An occurrence completed before spawned_at existed has already produced its
  // successor (or ended the series), so treat it as spawned to stay idempotent.
  conn
    .prepare("UPDATE tasks SET spawned_at = completed_at WHERE spawned_at IS NULL AND completed_at IS NOT NULL AND repeat IS NOT NULL")
    .run();
  repairDates(conn);
  const inbox = conn.prepare("SELECT id FROM lists WHERE is_inbox = 1").get();
  if (!inbox) {
    conn
      .prepare(
        "INSERT INTO lists (id, name, emoji, color, sort, is_inbox) VALUES (?, 'Inbox', '', '#8A8A8A', 0, 1)",
      )
      .run(crypto.randomUUID());
  }
  normalizeListIcons(conn);
  seedColumns(conn);
  backfillTaskColumns(conn);
  database = conn;
  return conn;
}

/**
 * A list used to have an icon column while the name could also start with an
 * emoji, which rendered two icons ("📁 🏡Family"). Move the name's emoji into
 * the column once so icon + name stay the single representation. Idempotent.
 */
function normalizeListIcons(conn: DatabaseSync): void {
  const rows = conn.prepare("SELECT id, name, emoji FROM lists").all() as { id: string; name: string; emoji: string }[];
  const update = conn.prepare("UPDATE lists SET name = ?, emoji = ? WHERE id = ?");
  for (const row of rows) {
    const parsed = splitLeadingEmoji(row.name);
    if (!parsed.emoji || !parsed.name) continue;
    if (parsed.emoji === row.emoji && parsed.name === row.name) continue;
    update.run(parsed.name, parsed.emoji, row.id);
  }
}

/**
 * Moves the single remind_at stamp into task_reminders, then drops the column so
 * there is exactly one source of truth. Idempotent: a boot that crashed between
 * the copy and the drop finds the rows already present.
 */
function migrateReminders(conn: DatabaseSync, hasRemindAt: boolean): void {
  if (!hasRemindAt) return;
  const rows = conn.prepare("SELECT id, remind_at FROM tasks WHERE remind_at IS NOT NULL").all() as {
    id: string;
    remind_at: string;
  }[];
  const existing = new Set(
    (conn.prepare("SELECT DISTINCT task_id FROM task_reminders").all() as { task_id: string }[]).map((row) => row.task_id),
  );
  const insert = conn.prepare("INSERT INTO task_reminders (id, task_id, offset_min, at, sort) VALUES (?, ?, NULL, ?, 0)");
  for (const row of rows) {
    if (existing.has(row.id)) continue;
    insert.run(crypto.randomUUID(), row.id, row.remind_at);
  }
  conn.exec("ALTER TABLE tasks DROP COLUMN remind_at");
}

/**
 * Clears start_at/end_at values that are not valid stamps. A malformed row used
 * to reach the browser and crash the whole board, so it is repaired at boot.
 */
function repairDates(conn: DatabaseSync): number {
  const rows = conn.prepare("SELECT id, start_at, end_at FROM tasks WHERE start_at IS NOT NULL OR end_at IS NOT NULL").all() as {
    id: string;
    start_at: string | null;
    end_at: string | null;
  }[];
  const broken = rows.filter((row) => (row.start_at != null && !isStamp(row.start_at)) || (row.end_at != null && !isStamp(row.end_at)));
  if (broken.length === 0) return 0;
  const fix = conn.prepare("UPDATE tasks SET start_at = ?, end_at = ? WHERE id = ?");
  for (const row of broken) {
    fix.run(isStamp(row.start_at) ? row.start_at : null, isStamp(row.end_at) ? row.end_at : null, row.id);
  }
  return broken.length;
}

export function repairBadDates(): number {
  return repairDates(db());
}

/** Drops the cached connection; used by tests that own a scratch database. */
export function resetDb(): void {
  database?.close();
  database = null;
}

let txDepth = 0;

/**
 * Runs fn between BEGIN IMMEDIATE and COMMIT so a multi-step write either lands
 * whole or not at all. Re-entrant: a nested call joins the outer transaction.
 * fn must be synchronous.
 */
export function tx<T>(fn: () => T): T {
  if (txDepth > 0) return fn();
  const conn = db();
  conn.exec("BEGIN IMMEDIATE");
  txDepth += 1;
  try {
    const value = fn();
    conn.exec("COMMIT");
    return value;
  } catch (error) {
    try {
      conn.exec("ROLLBACK");
    } catch {
      // The original failure is the one worth reporting.
    }
    throw error;
  } finally {
    txDepth -= 1;
  }
}

export function inboxId(): string {
  const row = db().prepare("SELECT id FROM lists WHERE is_inbox = 1").get() as { id: string };
  return row.id;
}

type RawTask = {
  id: string;
  title: string;
  notes: string;
  list_id: string;
  column_id: string | null;
  list_name: string;
  list_emoji: string;
  list_color: string;
  is_inbox: number;
  priority: Priority;
  start_at: string | null;
  end_at: string | null;
  all_day: number;
  completed_at: string | null;
  deleted_at: string | null;
  sort: number;
  parent_id: string | null;
  repeat: string | null;
  repeat_until: string | null;
  repeat_left: number | null;
  spawned_at: string | null;
};

export function loadTasks(): TaskRow[] {
  const rows = db()
    .prepare(
      `SELECT t.id, t.title, t.notes, t.list_id, t.column_id, l.name AS list_name, l.emoji AS list_emoji,
              l.color AS list_color, l.is_inbox, t.priority, t.start_at, t.end_at, t.all_day,
              t.completed_at, t.deleted_at, t.sort, t.parent_id, t.repeat, t.repeat_until, t.repeat_left,
              t.spawned_at
       FROM tasks t JOIN lists l ON l.id = t.list_id`,
    )
    .all() as RawTask[];
  const links = db()
    .prepare(
      `SELECT tt.task_id, g.id, g.name, g.color
       FROM task_tags tt JOIN tags g ON g.id = tt.tag_id
       ORDER BY g.name`,
    )
    .all() as { task_id: string; id: string; name: string; color: string }[];
  const byTask = new Map<string, Tag[]>();
  for (const link of links) {
    const list = byTask.get(link.task_id) ?? [];
    list.push({ id: link.id, name: link.name, color: link.color });
    byTask.set(link.task_id, list);
  }
  const reminderRows = db()
    .prepare(
      `SELECT id, task_id, offset_min, at, fired_at, missed_at, sort
       FROM task_reminders ORDER BY sort, rowid`,
    )
    .all() as {
    id: string;
    task_id: string;
    offset_min: number | null;
    at: string | null;
    fired_at: string | null;
    missed_at: string | null;
    sort: number;
  }[];
  const remindersByTask = new Map<string, typeof reminderRows>();
  for (const reminder of reminderRows) {
    const list = remindersByTask.get(reminder.task_id) ?? [];
    list.push(reminder);
    remindersByTask.set(reminder.task_id, list);
  }
  return rows.map((row) => {
    const reminders = (remindersByTask.get(row.id) ?? []).map((reminder) => ({
      id: reminder.id,
      offsetMin: reminder.offset_min,
      at: reminder.at,
      dueAt:
        reminder.offset_min == null
          ? reminder.at
          : row.start_at
            ? offsetStamp(row.start_at, reminder.offset_min)
            : null,
      firedAt: reminder.fired_at,
      missedAt: reminder.missed_at,
      sort: reminder.sort,
    }));
    const pending = reminders.filter((reminder) => reminder.dueAt && !reminder.firedAt && !reminder.missedAt);
    return {
      id: row.id,
      title: row.title,
      notes: row.notes,
      listId: row.list_id,
      columnId: row.column_id,
      listName: row.list_name,
      listEmoji: row.list_emoji,
      listColor: row.list_color,
      listInbox: row.is_inbox === 1,
      priority: row.priority,
      startAt: row.start_at,
      endAt: row.end_at,
      allDay: row.all_day === 1,
      completedAt: row.completed_at,
      deletedAt: row.deleted_at,
      sort: row.sort,
      tags: byTask.get(row.id) ?? [],
      parentId: row.parent_id,
      repeat: parseRepeat(row.repeat) ?? null,
      repeatUntil: row.repeat_until,
      repeatLeft: row.repeat_left,
      remindAt: pending.length > 0 ? pending.map((reminder) => reminder.dueAt!).sort()[0] : null,
      reminders,
      spawnedAt: row.spawned_at,
    };
  });
}

export function id(): string {
  return crypto.randomUUID();
}
