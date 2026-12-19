import type { Context } from "hono";
import { Hono } from "hono";
import { columnsFor, ensureColumns, firstColumnId } from "./columns.js";
import { db, id, inboxId, loadTasks, tx, type Priority, type TaskRow } from "./db.js";
import { splitLeadingEmoji } from "./emoji.js";
import { noteCounts } from "./notes.js";
import {
  addDays,
  formatDay,
  groupTitle,
  inNext7,
  interval,
  isOverdue,
  isStamp,
  nowStamp,
  trashStamp,
  overlapsDay,
  parseStamp,
  primaryBucket,
  shiftStamp,
  startOfDay,
  type Bucket,
  type Schedule,
} from "./dates.js";
import { encodeRepeat, nextStart, parseRepeat, pinRepeat, type RepeatRule } from "./repeat.js";

const PRIORITIES: Priority[] = ["none", "low", "medium", "high"];

export type TaskJson = TaskRow & { bucket: Bucket; subtasks: TaskJson[] };

type Query = {
  q?: string;
  listId?: string;
  tagId?: string;
  priority?: string;
  status?: "open" | "completed" | "all";
  from?: string;
  to?: string;
};

function schedule(task: TaskRow): Schedule {
  return { startAt: task.startAt, endAt: task.endAt, allDay: task.allDay };
}

function withBucket(task: TaskRow, now: Date): TaskJson {
  return { ...task, bucket: primaryBucket(schedule(task), now), subtasks: [] };
}

function present(task: TaskRow, all: TaskRow[], now: Date): TaskJson {
  const json = withBucket(task, now);
  if (task.parentId) return json;
  json.subtasks = all
    .filter((item) => item.parentId === task.id && !item.deletedAt)
    .sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title))
    .map((item) => withBucket(item, now));
  return json;
}

function one(taskId: string, now = new Date()): TaskJson {
  const all = loadTasks();
  const task = all.find((item) => item.id === taskId);
  if (!task) throw new Error("Task not found");
  return present(task, all, now);
}

function matchesQuery(task: TaskRow, query: Query, now: Date): boolean {
  const status = query.status ?? "open";
  if (status === "open" && task.completedAt) return false;
  if (status === "completed" && !task.completedAt) return false;
  if (query.listId && task.listId !== query.listId) return false;
  if (query.tagId && !task.tags.some((tag) => tag.id === query.tagId)) return false;
  if (query.priority && task.priority !== query.priority) return false;
  if (query.q) {
    const hay = `${task.title} ${task.notes} ${task.tags.map((tag) => tag.name).join(" ")}`.toLowerCase();
    if (!hay.includes(query.q.toLowerCase())) return false;
  }
  if (query.from || query.to) {
    const span = interval(schedule(task));
    if (!span) return false;
    if (query.from && span.end < parseStamp(query.from)) return false;
    if (query.to) {
      const end = parseStamp(query.to);
      end.setHours(23, 59, 59, 999);
      if (span.start > end) return false;
    }
  }
  return true;
}

function inView(task: TaskRow, view: string, listId: string | undefined, now: Date): boolean {
  if (view === "trash") return task.deletedAt != null;
  if (task.deletedAt) return false;
  if (view === "range" || view === "search") return true;
  if (view === "completed") return task.completedAt != null;
  if (task.completedAt) return false;
  if (view === "inbox") return task.listInbox;
  if (view === "list") return task.listId === listId;
  if (view === "all") return true;
  if (view === "today") return isOverdue(schedule(task), now) || overlapsDay(schedule(task), now);
  if (view === "tomorrow") return overlapsDay(schedule(task), addDays(startOfDay(now), 1));
  if (view === "next7") return inNext7(schedule(task), now);
  return false;
}

/** The same containment as inView, but a completed task still belongs to it. */
function inScope(task: TaskRow, view: string, listId: string | undefined, now: Date): boolean {
  if (task.deletedAt) return false;
  if (view === "completed" || view === "all" || view === "search" || view === "range") return true;
  if (view === "inbox") return task.listInbox;
  if (view === "list") return task.listId === listId;
  if (view === "today") return isOverdue(schedule(task), now) || overlapsDay(schedule(task), now);
  if (view === "tomorrow") return overlapsDay(schedule(task), addDays(startOfDay(now), 1));
  if (view === "next7") return inNext7(schedule(task), now);
  return false;
}

function groupKey(task: TaskRow, view: string, now: Date): Bucket {
  if (view === "today") return "today";
  if (view === "tomorrow") return "tomorrow";
  if (view === "next7") return "next7";
  return primaryBucket(schedule(task), now);
}

const ORDER: Bucket[] = ["today", "tomorrow", "next7", "later", "nodate"];

export function taskPayload(view: string, listId: string | undefined, query: Query, now = new Date()) {
  const all = loadTasks();
  let tasks: TaskRow[];
  if (view === "search") {
    // A subtask match surfaces its parent instead of a second, context-free row.
    const matched = all.filter((task) => !task.deletedAt && matchesQuery(task, query, now));
    const matchedIds = new Set(matched.map((task) => task.id));
    const parentIds = new Set(matched.filter((task) => task.parentId).map((task) => task.parentId!));
    tasks = all.filter(
      (task) => !task.deletedAt && !task.parentId && (matchedIds.has(task.id) || parentIds.has(task.id)),
    );
  } else {
    tasks = all.filter((task) => inView(task, view, listId, now) && !task.parentId);
    if (view === "range") tasks = tasks.filter((task) => matchesQuery(task, { ...query, status: "all" }, now));
  }
  tasks.sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title));
  const json = tasks.map((task) => present(task, all, now));
  if (view === "completed") {
    json.sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  }
  if (view === "trash") {
    json.sort((a, b) => (b.deletedAt ?? "").localeCompare(a.deletedAt ?? ""));
  }
  const grouped = new Map<Bucket, TaskJson[]>();
  for (const task of json) {
    if (task.completedAt && view !== "search" && view !== "trash") continue;
    const key = groupKey(task, view, now);
    const list = grouped.get(key) ?? [];
    list.push(task);
    grouped.set(key, list);
  }
  const groups = ORDER.filter((key) => grouped.has(key)).map((key) => ({
    key,
    title: groupTitle(key, now),
    tasks: grouped.get(key) ?? [],
  }));
  const doneStamp = formatDay(now);
  const completedAll = all
    .filter((task) => !task.deletedAt && !task.parentId && task.completedAt)
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))
    .map((task) => present(task, all, now));
  // The Completed section used to be built from the open-task list, so it was
  // always empty outside Today. Scope the completed pool separately.
  const completed =
    view === "search" || view === "range" || view === "trash" || view === "completed"
      ? []
      : completedAll.filter((task) =>
          view === "today"
            ? task.completedAt?.slice(0, 10) === doneStamp
            : inScope(task, view, listId, now),
        );
  const completedToday = completedAll.filter((task) => task.completedAt?.slice(0, 10) === doneStamp);
  return { tasks: json, groups, completed, completedToday };
}

function readQuery(c: Context): Query {
  const status = c.req.query("status");
  return {
    q: c.req.query("q") || undefined,
    listId: c.req.query("listId") || undefined,
    tagId: c.req.query("tagId") || undefined,
    priority: c.req.query("priority") || undefined,
    status: status === "completed" || status === "all" || status === "open" ? status : undefined,
    from: c.req.query("from") || undefined,
    to: c.req.query("to") || undefined,
  };
}

function replaceTags(taskId: string, tagIds: string[]) {
  const conn = db();
  conn.prepare("DELETE FROM task_tags WHERE task_id = ?").run(taskId);
  const insert = conn.prepare("INSERT INTO task_tags (task_id, tag_id) VALUES (?, ?)");
  for (const tagId of tagIds) insert.run(taskId, tagId);
}

function knownTagIds(tagIds: string[]): boolean {
  if (tagIds.length === 0) return true;
  const rows = db().prepare("SELECT id FROM tags").all() as { id: string }[];
  const known = new Set(rows.map((row) => row.id));
  return tagIds.every((tagId) => known.has(tagId));
}

function copyTags(fromId: string, toId: string) {
  const rows = db().prepare("SELECT tag_id FROM task_tags WHERE task_id = ?").all(fromId) as { tag_id: string }[];
  const insert = db().prepare("INSERT INTO task_tags (task_id, tag_id) VALUES (?, ?)");
  for (const row of rows) insert.run(toId, row.tag_id);
}

function readRepeat(value: unknown, current: RepeatRule | null): RepeatRule | null | undefined {
  if (value === undefined) return current;
  return parseRepeat(value);
}

function readUntil(value: unknown, current: string | null): string | null | undefined {
  if (value === undefined) return current;
  if (value === null || value === "") return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return undefined;
}

function readLeft(value: unknown, current: number | null): number | null | undefined {
  if (value === undefined) return current;
  if (value === null || value === "") return null;
  const count = Number(value);
  if (Number.isInteger(count) && count >= 1 && count <= 999) return count;
  return undefined;
}

function readSort(value: unknown, current: number): number | undefined {
  if (value === undefined) return current;
  const sort = Number(value);
  return Number.isInteger(sort) ? sort : undefined;
}

function placeSpecific(rule: RepeatRule | null, startAt: string | null, endAt: string | null, allDay: boolean) {
  if (!(rule?.kind === "custom" && rule.basis === "dates")) return { startAt, endAt, allDay };
  const current = (startAt || endAt)?.slice(0, 10);
  if (current && rule.dates.includes(current)) return { startAt, endAt, allDay };
  const pick = [...rule.dates].sort()[0];
  return { startAt: pick, endAt: pick, allDay: true };
}

function readRemind(value: unknown, current: string | null): string | null | undefined {
  if (value === undefined) return current;
  if (value === null || value === "") return null;
  return isStamp(value) ? value : undefined;
}

const REMIND_MIN = -525600;
const REMIND_MAX = 525600;
const REMIND_GRACE_MS = 12 * 60 * 60 * 1000;

type ReminderSpec = { offsetMin: number | null; at: string | null };

/** Exactly one of offsetMin / at, validated; undefined means the input is unusable. */
function readReminderSpec(input: unknown): ReminderSpec | undefined {
  if (!input || typeof input !== "object") return undefined;
  const body = input as { offsetMin?: unknown; at?: unknown };
  const hasOffset = body.offsetMin !== undefined && body.offsetMin !== null && body.offsetMin !== "";
  const hasAt = body.at !== undefined && body.at !== null && body.at !== "";
  if (hasOffset === hasAt) return undefined;
  if (hasOffset) {
    const offset = Number(body.offsetMin);
    if (!Number.isInteger(offset) || offset < REMIND_MIN || offset > REMIND_MAX) return undefined;
    return { offsetMin: offset, at: null };
  }
  if (!isStamp(body.at)) return undefined;
  return { offsetMin: null, at: String(body.at) };
}

function sameReminder(a: ReminderSpec, b: { offsetMin: number | null; at: string | null }): boolean {
  return a.offsetMin === b.offsetMin && a.at === b.at;
}

function reminderInsert(taskId: string, spec: ReminderSpec, sort: number): string {
  const reminderId = id();
  db()
    .prepare("INSERT INTO task_reminders (id, task_id, offset_min, at, sort) VALUES (?, ?, ?, ?, ?)")
    .run(reminderId, taskId, spec.offsetMin, spec.at, sort);
  return reminderId;
}

function replaceReminders(taskId: string, specs: ReminderSpec[]) {
  db().prepare("DELETE FROM task_reminders WHERE task_id = ?").run(taskId);
  let sort = 0;
  for (const spec of specs) reminderInsert(taskId, spec, sort++);
}

function copyReminders(from: TaskRow, toId: string, days: number) {
  let sort = 0;
  for (const reminder of from.reminders) {
    const at = reminder.at ? shiftStamp(reminder.at, days) : null;
    reminderInsert(toId, { offsetMin: reminder.offsetMin, at }, sort++);
  }
}

function validReminderList(value: unknown, startAt: string | null): ReminderSpec[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const specs: ReminderSpec[] = [];
  for (const item of value) {
    const spec = readReminderSpec(item);
    if (!spec) return undefined;
    if (spec.offsetMin != null && !startAt) return undefined;
    if (specs.some((existing) => sameReminder(spec, existing))) return undefined;
    specs.push(spec);
  }
  return specs;
}

/** undefined means the caller sent something that is neither a stamp nor empty. */
function readStamp(value: unknown, current: string | null): string | null | undefined {
  if (value === undefined) return current;
  if (value === null || value === "") return null;
  return isStamp(value) ? value : undefined;
}

function insertTask(fields: {
  title: string;
  notes: string;
  listId: string;
  columnId: string | null;
  priority: Priority;
  startAt: string | null;
  endAt: string | null;
  allDay: boolean;
  sort: number;
  parentId: string | null;
  repeat: RepeatRule | null;
  repeatUntil: string | null;
  repeatLeft: number | null;
}): string {
  const taskId = id();
  const stamp = nowStamp();
  db()
    .prepare(
      `INSERT INTO tasks (id, title, notes, list_id, column_id, priority, start_at, end_at, all_day, sort, created_at, updated_at, parent_id, repeat, repeat_until, repeat_left)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      taskId,
      fields.title,
      fields.notes,
      fields.listId,
      fields.columnId,
      fields.priority,
      fields.startAt,
      fields.endAt,
      fields.allDay ? 1 : 0,
      fields.sort,
      stamp,
      stamp,
      fields.parentId,
      encodeRepeat(fields.repeat),
      fields.repeatUntil,
      fields.repeatLeft,
    );
  return taskId;
}

function nextSort(): number {
  const sortRow = db().prepare("SELECT COALESCE(MAX(sort), 0) AS sort FROM tasks").get() as { sort: number };
  return sortRow.sort + 1;
}

function hardDelete(taskId: string) {
  tx(() => hardDeleteRows(taskId));
}

function hardDeleteRows(taskId: string) {
  const children = db().prepare("SELECT id FROM tasks WHERE parent_id = ?").all(taskId) as { id: string }[];
  for (const child of children) {
    db().prepare("DELETE FROM task_tags WHERE task_id = ?").run(child.id);
    db().prepare("DELETE FROM task_reminders WHERE task_id = ?").run(child.id);
    db().prepare("DELETE FROM tasks WHERE id = ?").run(child.id);
  }
  db().prepare("DELETE FROM task_tags WHERE task_id = ?").run(taskId);
  db().prepare("DELETE FROM task_reminders WHERE task_id = ?").run(taskId);
  db().prepare("DELETE FROM tasks WHERE id = ?").run(taskId);
}

function dayShift(from: string, to: string): number {
  const start = startOfDay(parseStamp(from)).getTime();
  const end = startOfDay(parseStamp(to)).getTime();
  return Math.round((end - start) / 86400000);
}

function spawnNext(current: TaskRow, completedAt: string): string | null {
  if (current.parentId || !current.repeat) return null;
  const anchor = current.startAt || current.endAt;
  if (!anchor || current.repeatLeft === 1) return null;
  const repeat = pinRepeat(current.repeat, anchor, false);
  if (!repeat) return null;
  const nextAnchor = nextStart(repeat, anchor, completedAt, current.repeatUntil, new Date());
  if (!nextAnchor) return null;
  const days = dayShift(anchor, nextAnchor);
  const startAt = shiftStamp(current.startAt, days);
  const endAt = shiftStamp(current.endAt, days);
  const taskId = insertTask({
    title: current.title,
    notes: current.notes,
    listId: current.listId,
    columnId: current.columnId,
    priority: current.priority,
    startAt,
    endAt,
    allDay: current.allDay,
    sort: nextSort(),
    parentId: null,
    repeat,
    repeatUntil: current.repeatUntil,
    repeatLeft: current.repeatLeft == null ? null : current.repeatLeft - 1,
  });
  copyTags(current.id, taskId);
  copyReminders(current, taskId, days);
  const children = loadTasks().filter((item) => item.parentId === current.id && !item.deletedAt && !item.completedAt);
  for (const child of children) {
    const childId = insertTask({
      title: child.title,
      notes: child.notes,
      listId: current.listId,
      columnId: null,
      priority: child.priority,
      startAt: shiftStamp(child.startAt, days),
      endAt: shiftStamp(child.endAt, days),
      allDay: child.allDay,
      sort: child.sort,
      parentId: taskId,
      repeat: null,
      repeatUntil: null,
      repeatLeft: null,
    });
    copyTags(child.id, childId);
    copyReminders(child, childId, days);
  }
  db().prepare("UPDATE tasks SET spawned_at = ? WHERE id = ?").run(completedAt, current.id);
  return taskId;
}

export const taskRoutes = new Hono();

export function dueReminders(now = new Date()) {
  const stamp = nowStamp(now);
  const cutoff = nowStamp(new Date(now.getTime() - REMIND_GRACE_MS));
  const due: { id: string; taskId: string; title: string; notes: string; dueAt: string }[] = [];
  const missed: string[] = [];
  for (const task of loadTasks()) {
    if (task.deletedAt || task.completedAt) continue;
    for (const reminder of task.reminders) {
      if (reminder.firedAt || reminder.missedAt || !reminder.dueAt) continue;
      if (reminder.dueAt > stamp) continue;
      // A reminder from last month should not ambush the user at launch; it is
      // recorded as missed instead of firing.
      if (reminder.dueAt < cutoff) {
        missed.push(reminder.id);
        continue;
      }
      due.push({ id: reminder.id, taskId: task.id, title: task.title, notes: task.notes, dueAt: reminder.dueAt });
    }
  }
  if (missed.length > 0) {
    const mark = db().prepare("UPDATE task_reminders SET missed_at = ? WHERE id = ?");
    for (const reminderId of missed) mark.run(stamp, reminderId);
  }
  return due.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

taskRoutes.post("/reorder", async (c) => {
  const body = await c.req.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? (body.ids as unknown[]).map((item) => String(item)) : [];
  if (ids.length === 0 || new Set(ids).size !== ids.length) return c.json({ error: "ids must be unique" }, 400);
  const all = loadTasks();
  const rows = ids.map((taskId) => all.find((item) => item.id === taskId));
  if (rows.some((row) => !row)) return c.json({ error: "Task not found" }, 404);
  const parentKeys = new Set(rows.map((row) => row!.parentId ?? ""));
  if (parentKeys.size !== 1) return c.json({ error: "Tasks must share a parent" }, 400);
  tx(() => {
    let sort = nextSort();
    const update = db().prepare("UPDATE tasks SET sort = ?, updated_at = ? WHERE id = ?");
    const stamp = nowStamp();
    for (const taskId of ids) {
      update.run(sort, stamp, taskId);
      sort += 1;
    }
  });
  return c.json({ ok: true });
});

taskRoutes.get("/", (c) => {
  const view = c.req.query("view") || "all";
  const listId = c.req.query("listId") || undefined;
  const allowed = ["all", "today", "tomorrow", "next7", "inbox", "list", "completed", "trash", "search", "range"];
  if (!allowed.includes(view)) return c.json({ error: "Unknown view" }, 400);
  if (view === "list" && !listId) return c.json({ error: "listId is required" }, 400);
  return c.json(taskPayload(view, listId, readQuery(c)));
});

taskRoutes.get("/:taskId", (c) => {
  try {
    return c.json(one(c.req.param("taskId")));
  } catch {
    return c.json({ error: "Task not found" }, 404);
  }
});

taskRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const title = String(body?.title ?? "").trim();
  if (!title) return c.json({ error: "Title is required" }, 400);
  const priority = (body?.priority as Priority) || "none";
  if (!PRIORITIES.includes(priority)) return c.json({ error: "Bad priority" }, 400);
  const tagIds = Array.isArray(body?.tagIds) ? (body.tagIds as string[]) : [];
  if (!knownTagIds(tagIds)) return c.json({ error: "Unknown tag" }, 400);
  const repeat = readRepeat(body?.repeat, null);
  if (repeat === undefined) return c.json({ error: "Bad repeat" }, 400);
  const repeatUntil = readUntil(body?.repeatUntil, null);
  const repeatLeft = readLeft(body?.repeatLeft, null);
  if (repeatUntil === undefined || repeatLeft === undefined) return c.json({ error: "Bad repeat end" }, 400);
  const remindAt = readRemind(body?.remindAt, null);
  if (remindAt === undefined) return c.json({ error: "Bad remindAt" }, 400);
  let parentId: string | null = body?.parentId ? String(body.parentId) : null;
  let list = (body?.listId as string | undefined) || inboxId();
  if (parentId) {
    const parent = loadTasks().find((item) => item.id === parentId);
    if (!parent || parent.parentId || parent.deletedAt) return c.json({ error: "Parent not found" }, 400);
    if (repeat) return c.json({ error: "Subtasks cannot repeat" }, 400);
    list = parent.listId;
    parentId = parent.id;
  } else if (!db().prepare("SELECT id FROM lists WHERE id = ? AND type = 'task'").get(list)) {
    return c.json({ error: "Not a task list" }, 400);
  }
  let columnId: string | null = null;
  if (!parentId) {
    ensureColumns(db(), list);
    if (body?.columnId !== undefined && body.columnId !== null && body.columnId !== "") {
      const column = columnsFor(db(), list).find((item) => item.id === String(body.columnId));
      if (!column) return c.json({ error: "Column not found" }, 400);
      columnId = column.id;
    } else {
      columnId = firstColumnId(db(), list);
    }
  }
  let startAt = readStamp(body?.startAt, null);
  let endAt = readStamp(body?.endAt, null);
  if (startAt === undefined || endAt === undefined) return c.json({ error: "Bad date" }, 400);
  let allDay = Boolean(body?.allDay);
  const placed = placeSpecific(parentId ? null : repeat, startAt, endAt, allDay);
  startAt = placed.startAt;
  endAt = placed.endAt;
  allDay = placed.allDay;
  if (repeat && !parentId && !startAt && !endAt) return c.json({ error: "Repeat needs a date" }, 400);
  const reminderSpecs: ReminderSpec[] = [];
  if (body?.reminders !== undefined) {
    const specs = validReminderList(body.reminders, startAt);
    if (!specs) return c.json({ error: "Bad reminders" }, 400);
    reminderSpecs.push(...specs);
  }
  if (remindAt) {
    const legacy: ReminderSpec = { offsetMin: null, at: remindAt };
    if (!reminderSpecs.some((existing) => sameReminder(legacy, existing))) reminderSpecs.push(legacy);
  }
  const pinned = parentId ? null : pinRepeat(repeat, startAt || endAt, true);
  const taskId = tx(() => {
    const createdId = insertTask({
    title,
    notes: String(body?.notes ?? ""),
    listId: list,
    columnId,
    priority,
    startAt,
    endAt,
    allDay,
    sort: nextSort(),
    parentId,
    repeat: pinned,
    repeatUntil: parentId || !repeat ? null : repeatUntil,
    repeatLeft: parentId || !repeat ? null : repeatLeft,
    });
    replaceTags(createdId, tagIds);
    replaceReminders(createdId, reminderSpecs);
    return createdId;
  });
  return c.json(one(taskId), 201);
});

taskRoutes.patch("/:taskId", async (c) => {
  const taskId = c.req.param("taskId");
  const current = loadTasks().find((item) => item.id === taskId);
  if (!current) return c.json({ error: "Task not found" }, 404);
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") return c.json({ error: "Expected JSON" }, 400);
  const title = body.title === undefined ? current.title : String(body.title).trim();
  if (!title) return c.json({ error: "Title is required" }, 400);
  const listId = body.listId === undefined ? current.listId : String(body.listId);
  if (!db().prepare("SELECT id FROM lists WHERE id = ? AND type = 'task'").get(listId)) {
    return c.json({ error: "Not a task list" }, 400);
  }
  const priority = (body.priority === undefined ? current.priority : body.priority) as Priority;
  if (!PRIORITIES.includes(priority)) return c.json({ error: "Bad priority" }, 400);
  if (Array.isArray(body.tagIds) && !knownTagIds(body.tagIds as string[])) return c.json({ error: "Unknown tag" }, 400);
  const repeat = readRepeat(body.repeat, current.repeat);
  if (repeat === undefined) return c.json({ error: "Bad repeat" }, 400);
  if (current.parentId && repeat) return c.json({ error: "Subtasks cannot repeat" }, 400);
  const repeatUntil = repeat ? readUntil(body.repeatUntil, current.repeatUntil) : null;
  const repeatLeft = repeat ? readLeft(body.repeatLeft, current.repeatLeft) : null;
  if (repeatUntil === undefined || repeatLeft === undefined) return c.json({ error: "Bad repeat end" }, 400);
  let startAt = readStamp(body.startAt, current.startAt);
  let endAt = readStamp(body.endAt, current.endAt);
  if (startAt === undefined || endAt === undefined) return c.json({ error: "Bad date" }, 400);
  let allDay = body.allDay === undefined ? current.allDay : Boolean(body.allDay);
  const placed = placeSpecific(repeat, startAt, endAt, allDay);
  startAt = placed.startAt;
  endAt = placed.endAt;
  allDay = placed.allDay;
  if (repeat && !startAt && !endAt) return c.json({ error: "Repeat needs a date" }, 400);
  const previousDay = (current.startAt || current.endAt || "").slice(0, 10);
  const nextDay = (startAt || endAt || "").slice(0, 10);
  const pinned = pinRepeat(repeat, startAt || endAt, body.repeat !== undefined || (nextDay !== "" && nextDay !== previousDay));
  const notes = body.notes === undefined ? current.notes : String(body.notes);
  let sort = readSort(body.sort, current.sort);
  if (sort === undefined) return c.json({ error: "Bad sort" }, 400);
  let columnId = current.columnId;
  if (!current.parentId) {
    if (body.columnId !== undefined) {
      if (body.columnId === null || body.columnId === "") {
        columnId = firstColumnId(db(), listId);
      } else {
        const column = columnsFor(db(), listId).find((item) => item.id === String(body.columnId));
        if (!column) return c.json({ error: "Column not found" }, 400);
        columnId = column.id;
      }
    } else if (listId !== current.listId) {
      ensureColumns(db(), listId);
      columnId = firstColumnId(db(), listId);
    }
  }
  if (columnId !== current.columnId && body.sort === undefined) sort = nextSort();
  if (body.remindAt !== undefined && body.reminders !== undefined) {
    return c.json({ error: "Send either remindAt or reminders" }, 400);
  }
  let reminderSpecs: ReminderSpec[] | null = null;
  if (body.reminders !== undefined) {
    const specs = validReminderList(body.reminders, startAt);
    if (!specs) return c.json({ error: "Bad reminders" }, 400);
    reminderSpecs = specs;
  } else if (body.remindAt !== undefined) {
    if (body.remindAt === null || body.remindAt === "") {
      reminderSpecs = [];
    } else if (isStamp(body.remindAt)) {
      reminderSpecs = [{ offsetMin: null, at: String(body.remindAt) }];
    } else {
      return c.json({ error: "Bad remindAt" }, 400);
    }
  }
  tx(() => {
    db()
      .prepare(
        `UPDATE tasks SET title = ?, notes = ?, list_id = ?, column_id = ?, priority = ?, start_at = ?, end_at = ?, all_day = ?, sort = ?, repeat = ?, repeat_until = ?, repeat_left = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(title, notes, listId, columnId, priority, startAt, endAt, allDay ? 1 : 0, sort, encodeRepeat(pinned), repeatUntil, repeatLeft, nowStamp(), taskId);
    if (reminderSpecs) replaceReminders(taskId, reminderSpecs);
    if (!current.parentId && listId !== current.listId) {
      db().prepare("UPDATE tasks SET list_id = ?, column_id = NULL, updated_at = ? WHERE parent_id = ?").run(listId, nowStamp(), taskId);
    }
    if (Array.isArray(body.tagIds)) replaceTags(taskId, body.tagIds as string[]);
  });
  return c.json(one(taskId));
});

taskRoutes.post("/:taskId/complete", async (c) => {
  const taskId = c.req.param("taskId");
  const current = loadTasks().find((item) => item.id === taskId);
  if (!current) return c.json({ error: "Task not found" }, 404);
  const body = await c.req.json().catch(() => ({}));
  const completed = body?.completed !== false;
  const stamp = nowStamp();
  // spawned_at makes the successor idempotent: unticking and ticking again must
  // not create a second copy of the next occurrence.
  const nextId = tx(() => {
    db().prepare("UPDATE tasks SET completed_at = ?, updated_at = ? WHERE id = ?").run(completed ? stamp : null, stamp, taskId);
    return completed && !current.spawnedAt ? spawnNext(current, stamp) : null;
  });
  const task = one(taskId);
  const next = nextId ? one(nextId) : null;
  return c.json(next ? { ...task, next } : task);
});

taskRoutes.post("/:taskId/reminders", async (c) => {
  const taskId = c.req.param("taskId");
  const current = loadTasks().find((item) => item.id === taskId);
  if (!current) return c.json({ error: "Task not found" }, 404);
  const body = await c.req.json().catch(() => null);
  const spec = readReminderSpec(body);
  if (!spec) return c.json({ error: "Reminder needs offsetMin or at" }, 400);
  if (spec.offsetMin != null && !current.startAt) return c.json({ error: "Reminder needs a start date" }, 400);
  if (current.reminders.some((reminder) => sameReminder(spec, reminder))) {
    return c.json({ error: "Reminder already exists" }, 400);
  }
  reminderInsert(taskId, spec, current.reminders.length);
  db().prepare("UPDATE tasks SET updated_at = ? WHERE id = ?").run(nowStamp(), taskId);
  return c.json(one(taskId), 201);
});

taskRoutes.delete("/:taskId/reminders/:reminderId", (c) => {
  const taskId = c.req.param("taskId");
  const current = loadTasks().find((item) => item.id === taskId);
  if (!current) return c.json({ error: "Task not found" }, 404);
  const row = db()
    .prepare("SELECT id FROM task_reminders WHERE id = ? AND task_id = ?")
    .get(c.req.param("reminderId"), taskId);
  if (!row) return c.json({ error: "Reminder not found" }, 404);
  db().prepare("DELETE FROM task_reminders WHERE id = ?").run(c.req.param("reminderId"));
  db().prepare("UPDATE tasks SET updated_at = ? WHERE id = ?").run(nowStamp(), taskId);
  return c.json(one(taskId));
});

taskRoutes.post("/:taskId/reminders/:reminderId/ack", (c) => {
  const taskId = c.req.param("taskId");
  const current = loadTasks().find((item) => item.id === taskId);
  if (!current) return c.json({ error: "Task not found" }, 404);
  const row = db()
    .prepare("SELECT id FROM task_reminders WHERE id = ? AND task_id = ?")
    .get(c.req.param("reminderId"), taskId);
  if (!row) return c.json({ error: "Reminder not found" }, 404);
  db().prepare("UPDATE task_reminders SET fired_at = ? WHERE id = ?").run(nowStamp(), c.req.param("reminderId"));
  return c.json(one(taskId));
});

/** Legacy endpoint: acknowledge every reminder on this task that is already due. */
taskRoutes.post("/:taskId/reminded", (c) => {
  const taskId = c.req.param("taskId");
  const current = loadTasks().find((item) => item.id === taskId);
  if (!current) return c.json({ error: "Task not found" }, 404);
  const stamp = nowStamp();
  const ack = db().prepare("UPDATE task_reminders SET fired_at = ? WHERE id = ?");
  for (const reminder of current.reminders) {
    if (!reminder.firedAt && !reminder.missedAt && reminder.dueAt && reminder.dueAt <= stamp) ack.run(stamp, reminder.id);
  }
  return c.json(one(taskId));
});

taskRoutes.post("/:taskId/restore", (c) => {
  const taskId = c.req.param("taskId");
  const current = loadTasks().find((item) => item.id === taskId);
  if (!current) return c.json({ error: "Task not found" }, 404);
  const stamp = nowStamp();
  tx(() => {
    db().prepare("UPDATE tasks SET deleted_at = NULL, updated_at = ? WHERE id = ?").run(stamp, taskId);
    // Only bring back the subtasks trashed together with the parent (same stamp);
    // one deleted on its own earlier stays in the trash.
    if (current.deletedAt) {
      db()
        .prepare("UPDATE tasks SET deleted_at = NULL, updated_at = ? WHERE parent_id = ? AND deleted_at = ?")
        .run(stamp, taskId, current.deletedAt);
    }
  });
  return c.json(one(taskId));
});

taskRoutes.delete("/:taskId", (c) => {
  const taskId = c.req.param("taskId");
  const current = loadTasks().find((item) => item.id === taskId);
  if (!current) return c.json({ error: "Task not found" }, 404);
  if (current.deletedAt || c.req.query("hard") === "1") {
    hardDelete(taskId);
    return c.json({ ok: true });
  }
  const stamp = nowStamp();
  // Keep the stamp of a subtask that was already in the trash, so restoring the
  // parent can tell it apart from the subtasks trashed together with it. The
  // trash stamp carries seconds and milliseconds: a minute stamp would match a
  // subtask trashed on its own in the same minute as its parent.
  db()
    .prepare("UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ? OR (parent_id = ? AND deleted_at IS NULL)")
    .run(trashStamp(), stamp, taskId, taskId);
  return c.json(one(taskId));
});

export const listRoutes = new Hono();

listRoutes.get("/", (c) => {
  const tasks = loadTasks().filter((task) => !task.deletedAt && !task.completedAt && !task.parentId);
  const counts = new Map<string, number>();
  for (const task of tasks) counts.set(task.listId, (counts.get(task.listId) ?? 0) + 1);
  const notes = noteCounts();
  const rows = db()
    .prepare(
      "SELECT id, name, emoji, color, sort, is_inbox, type FROM lists WHERE archived_at IS NULL ORDER BY is_inbox DESC, sort, name",
    )
    .all() as { id: string; name: string; emoji: string; color: string; sort: number; is_inbox: number; type: string }[];
  return c.json(
    rows.map((row) => {
      const type = row.type === "note" ? "note" : "task";
      return {
        id: row.id,
        name: row.name,
        emoji: row.emoji,
        color: row.color,
        sort: row.sort,
        inbox: row.is_inbox === 1,
        type,
        count: type === "note" ? (notes.get(row.id) ?? 0) : (counts.get(row.id) ?? 0),
      };
    }),
  );
});

listRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = splitLeadingEmoji(String(body?.name ?? ""));
  if (!parsed.name) return c.json({ error: "Name is required" }, 400);
  const type = body?.type === "note" ? "note" : "task";
  // Note lists get a note icon when the name carries none, so the two list
  // types stay distinguishable in the sidebar.
  const emoji = (parsed.emoji || String(body?.emoji ?? "")).slice(0, 32) || (type === "note" ? "📝" : "");
  const listId = id();
  const sortRow = db().prepare("SELECT COALESCE(MAX(sort), 0) AS sort FROM lists").get() as { sort: number };
  db()
    .prepare("INSERT INTO lists (id, name, emoji, color, sort, type, is_inbox) VALUES (?, ?, ?, ?, ?, ?, 0)")
    .run(listId, parsed.name, emoji, String(body?.color ?? "#4772FA"), sortRow.sort + 1, type);
  if (type === "task") ensureColumns(db(), listId);
  return c.json({ id: listId, name: parsed.name, emoji, type }, 201);
});

listRoutes.patch("/:listId", async (c) => {
  const listId = c.req.param("listId");
  const row = db().prepare("SELECT id, name, emoji, color, sort, is_inbox FROM lists WHERE id = ?").get(listId) as
    | { id: string; name: string; emoji: string; color: string; sort: number; is_inbox: number }
    | undefined;
  if (!row) return c.json({ error: "List not found" }, 404);
  const body = await c.req.json().catch(() => null);
  const parsed = body?.name === undefined ? null : splitLeadingEmoji(String(body.name));
  const name = parsed ? parsed.name : row.name;
  if (!name) return c.json({ error: "Name is required" }, 400);
  const sort = readSort(body?.sort, row.sort);
  if (sort === undefined) return c.json({ error: "Bad sort" }, 400);
  const emoji = (parsed?.emoji || (body?.emoji === undefined ? row.emoji : String(body.emoji))).slice(0, 32);
  db()
    .prepare("UPDATE lists SET name = ?, emoji = ?, color = ?, sort = ? WHERE id = ?")
    .run(
      name,
      emoji,
      body?.color === undefined ? row.color : String(body.color),
      sort,
      listId,
    );
  return c.json({ ok: true });
});

listRoutes.delete("/:listId", (c) => {
  const listId = c.req.param("listId");
  const row = db().prepare("SELECT is_inbox, type FROM lists WHERE id = ?").get(listId) as
    | { is_inbox: number; type: string }
    | undefined;
  if (!row) return c.json({ error: "List not found" }, 404);
  if (row.is_inbox === 1) return c.json({ error: "Inbox cannot be deleted" }, 400);
  if (row.type === "note") {
    tx(() => {
      db().prepare("DELETE FROM notes WHERE list_id = ?").run(listId);
      db().prepare("DELETE FROM lists WHERE id = ?").run(listId);
    });
    return c.json({ ok: true });
  }
  tx(() => {
    const target = inboxId();
    ensureColumns(db(), target);
    db()
      .prepare("UPDATE tasks SET list_id = ?, column_id = ? WHERE list_id = ?")
      .run(target, firstColumnId(db(), target), listId);
    db().prepare("DELETE FROM kanban_columns WHERE list_id = ?").run(listId);
    db().prepare("DELETE FROM lists WHERE id = ?").run(listId);
  });
  return c.json({ ok: true });
});

function readColumnName(value: unknown): string | null {
  const name = String(value ?? "").trim();
  return name && name.length <= 40 ? name : null;
}

listRoutes.get("/:listId/columns", (c) => {
  const listId = c.req.param("listId");
  if (!db().prepare("SELECT id FROM lists WHERE id = ?").get(listId)) return c.json({ error: "List not found" }, 404);
  ensureColumns(db(), listId);
  return c.json(columnsFor(db(), listId));
});

listRoutes.post("/:listId/columns", async (c) => {
  const listId = c.req.param("listId");
  if (!db().prepare("SELECT id FROM lists WHERE id = ?").get(listId)) return c.json({ error: "List not found" }, 404);
  const body = await c.req.json().catch(() => null);
  const name = readColumnName(body?.name);
  if (!name) return c.json({ error: "Column name is required (max 40 characters)" }, 400);
  ensureColumns(db(), listId);
  const columns = columnsFor(db(), listId);
  if (columns.some((column) => column.name.toLowerCase() === name.toLowerCase())) {
    return c.json({ error: "Column already exists" }, 400);
  }
  const sortRow = db()
    .prepare("SELECT COALESCE(MAX(sort), -1) AS sort FROM kanban_columns WHERE list_id = ?")
    .get(listId) as { sort: number };
  const columnId = id();
  db()
    .prepare("INSERT INTO kanban_columns (id, list_id, name, sort) VALUES (?, ?, ?, ?)")
    .run(columnId, listId, name, sortRow.sort + 1);
  return c.json({ id: columnId, name, sort: sortRow.sort + 1 }, 201);
});

listRoutes.patch("/:listId/columns/:columnId", async (c) => {
  const listId = c.req.param("listId");
  const columnId = c.req.param("columnId");
  const row = db()
    .prepare("SELECT id, name FROM kanban_columns WHERE id = ? AND list_id = ?")
    .get(columnId, listId) as { id: string; name: string } | undefined;
  if (!row) return c.json({ error: "Column not found" }, 404);
  const body = await c.req.json().catch(() => null);
  const name = readColumnName(body?.name);
  if (!name) return c.json({ error: "Column name is required (max 40 characters)" }, 400);
  const duplicate = columnsFor(db(), listId).some(
    (column) => column.id !== columnId && column.name.toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) return c.json({ error: "Column already exists" }, 400);
  db().prepare("UPDATE kanban_columns SET name = ? WHERE id = ?").run(name, columnId);
  return c.json({ id: columnId, name });
});

listRoutes.delete("/:listId/columns/:columnId", (c) => {
  const listId = c.req.param("listId");
  const columnId = c.req.param("columnId");
  const columns = columnsFor(db(), listId);
  if (!columns.some((column) => column.id === columnId)) return c.json({ error: "Column not found" }, 404);
  if (columns.length <= 1) return c.json({ error: "A board needs at least one column" }, 400);
  const target = columns.find((column) => column.id !== columnId)!.id;
  tx(() => {
    db().prepare("UPDATE tasks SET column_id = ? WHERE column_id = ? AND list_id = ?").run(target, columnId, listId);
    db().prepare("DELETE FROM kanban_columns WHERE id = ?").run(columnId);
  });
  return c.json({ ok: true });
});

export const tagRoutes = new Hono();

tagRoutes.get("/", (c) => {
  const rows = db().prepare("SELECT id, name, color FROM tags ORDER BY name").all();
  return c.json(rows);
});

tagRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const name = String(body?.name ?? "").trim();
  if (!name) return c.json({ error: "Name is required" }, 400);
  const tagId = id();
  try {
    db().prepare("INSERT INTO tags (id, name, color) VALUES (?, ?, ?)").run(tagId, name, String(body?.color ?? "#4CAF50"));
  } catch {
    return c.json({ error: "Tag already exists" }, 400);
  }
  return c.json({ id: tagId, name, color: String(body?.color ?? "#4CAF50") }, 201);
});

tagRoutes.delete("/:tagId", (c) => {
  const tagId = c.req.param("tagId");
  tx(() => {
    db().prepare("DELETE FROM task_tags WHERE tag_id = ?").run(tagId);
    db().prepare("DELETE FROM tags WHERE id = ?").run(tagId);
  });
  return c.json({ ok: true });
});

export const filterRoutes = new Hono();

filterRoutes.get("/", (c) => {
  const rows = db().prepare("SELECT id, name, query_json FROM filters ORDER BY name").all() as {
    id: string;
    name: string;
    query_json: string;
  }[];
  return c.json(rows.map((row) => ({ id: row.id, name: row.name, query: JSON.parse(row.query_json) })));
});

filterRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const name = String(body?.name ?? "").trim();
  if (!name || !body?.query) return c.json({ error: "Name and query are required" }, 400);
  const filterId = id();
  db().prepare("INSERT INTO filters (id, name, query_json) VALUES (?, ?, ?)").run(filterId, name, JSON.stringify(body.query));
  return c.json({ id: filterId, name, query: body.query }, 201);
});

filterRoutes.delete("/:filterId", (c) => {
  db().prepare("DELETE FROM filters WHERE id = ?").run(c.req.param("filterId"));
  return c.json({ ok: true });
});

export const summaryRoutes = new Hono();

summaryRoutes.get("/", (c) => {
  const from = c.req.query("from");
  const now = new Date();
  const start = from ? parseStamp(from) : startOfDay(now);
  const end = addDays(start, 7);
  const endInclusive = addDays(start, 6);
  const tasks = loadTasks().filter((task) => !task.deletedAt && !task.parentId);
  const undone = tasks.filter((task) => {
    if (task.completedAt) return false;
    const span = interval(schedule(task));
    if (!span) return false;
    return span.start < end && span.end >= start;
  });
  const completed = tasks.filter((task) => {
    if (!task.completedAt) return false;
    const at = parseStamp(task.completedAt.slice(0, 10));
    return at >= start && at < end;
  });
  return c.json({
    from: formatDay(start),
    to: formatDay(endInclusive),
    undone: undone.map((task) => withBucket(task, now)),
    completed: completed.map((task) => withBucket(task, now)),
  });
});

export function counts(now = new Date()) {
  const open = loadTasks().filter((task) => !task.deletedAt && !task.completedAt && !task.parentId);
  const countView = (view: string) => open.filter((task) => inView(task, view, undefined, now)).length;
  const lists: Record<string, number> = {};
  for (const task of open) lists[task.listId] = (lists[task.listId] ?? 0) + 1;
  return {
    all: open.length,
    today: countView("today"),
    tomorrow: countView("tomorrow"),
    next7: countView("next7"),
    inbox: open.filter((task) => task.listInbox).length,
    lists,
  };
}
