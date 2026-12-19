import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
import { app } from "./app.js";
import { formatDay } from "./dates.js";

const INSTRUCTIONS = `TickDone is this machine's local task manager (lists, tasks, subtasks, notes). Use the tools to read that data and to create or change tasks. Reply in the user's language.

Time is local, with no timezone. Stamps are YYYY-MM-DD for an all-day task, or YYYY-MM-DDTHH:mm when the task has a time. Call overview first for "what do I have", "today", or a briefing. Use list_tasks to narrow a view and get_task before editing a task you only know by title.

create_task lands in Inbox unless list is set. Match a list by its name. Unknown tag names are created. repeat is daily, weekly, monthly, yearly, or weekday and needs a date. priority is none, low, medium, or high. remindOffsetMin is minutes before the start (negative means after).

delete_task moves a task to trash. restore_task brings it back. complete_task marks it done and, for a repeating task, creates the next occurrence. Never invent an id; copy it from a tool result.`;

const VIEWS = ["all", "today", "tomorrow", "next7", "inbox", "list", "completed", "trash", "search", "range"] as const;
const PRIORITIES = ["none", "low", "medium", "high"] as const;
const REPEATS = ["daily", "weekly", "monthly", "yearly", "weekday"] as const;

type ListRow = {
  id: string;
  name: string;
  emoji: string;
  color: string;
  inbox: boolean;
  type: string;
  count: number;
};

type TagRow = { id: string; name: string; color: string };

type TaskRow = {
  id: string;
  title: string;
  notes: string;
  listId: string;
  listName: string;
  listEmoji: string;
  priority: string;
  startAt: string | null;
  endAt: string | null;
  allDay: boolean;
  completedAt: string | null;
  deletedAt: string | null;
  bucket?: string;
  tags: { id: string; name: string }[];
  parentId: string | null;
  repeat: { kind: string } | null;
  reminders?: { offsetMin: number | null; at: string | null; dueAt: string | null }[];
  subtasks?: TaskRow[];
  next?: TaskRow;
};

type NoteRow = {
  id: string;
  listId: string;
  title: string;
  content: string;
  pinned: boolean;
  updatedAt: string;
};

type ToolOk = { content: [{ type: "text"; text: string }] };
type ToolErr = { content: [{ type: "text"; text: string }]; isError: true };

const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const writes = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

let transport: "http" | "local" | null = null;

function apiBase(): string {
  return (process.env.TICKDONE_API ?? "http://127.0.0.1:8797").replace(/\/$/, "");
}

/** The running app is the single writer when it is up. Otherwise this process opens the database. */
async function useHttp(): Promise<boolean> {
  if (process.env.TICKDONE_MCP_LOCAL === "1") return false;
  if (transport) return transport === "http";
  try {
    const res = await fetch(`${apiBase()}/api/health`, { signal: AbortSignal.timeout(400) });
    transport = res.ok ? "http" : "local";
  } catch {
    transport = "local";
  }
  return transport === "http";
}

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init = {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
  let res: Response | null = null;
  if (await useHttp()) {
    try {
      res = await fetch(`${apiBase()}${path}`, init);
    } catch {
      // The app was closed after the first probe: fall back to the database file
      // for this call and every later one instead of failing until a restart.
      transport = "local";
    }
  }
  if (!res) res = await app.request(path, init);
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const message =
      data && typeof data === "object" && "error" in data ? String((data as { error: unknown }).error) : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

function textResult(data: unknown): ToolOk {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function errorResult(error: unknown): ToolErr {
  const message = error instanceof Error ? error.message : String(error);
  return { content: [{ type: "text", text: message }], isError: true };
}

async function run(fn: () => Promise<unknown>): Promise<ToolOk | ToolErr> {
  try {
    return textResult(await fn());
  } catch (error) {
    return errorResult(error);
  }
}

function card(task: TaskRow) {
  return {
    id: task.id,
    title: task.title,
    notes: task.notes || undefined,
    list: task.listEmoji ? `${task.listEmoji} ${task.listName}` : task.listName,
    listId: task.listId,
    priority: task.priority,
    startAt: task.startAt,
    endAt: task.endAt,
    allDay: task.allDay || undefined,
    completedAt: task.completedAt,
    deletedAt: task.deletedAt,
    bucket: task.bucket,
    tags: task.tags.map((tag) => tag.name),
    repeat: task.repeat?.kind ?? null,
    reminders: task.reminders?.map((reminder) => ({
      offsetMin: reminder.offsetMin,
      at: reminder.at,
      dueAt: reminder.dueAt,
    })),
    subtasks: (task.subtasks ?? []).map((sub) => ({
      id: sub.id,
      title: sub.title,
      completedAt: sub.completedAt,
    })),
    next: task.next ? { id: task.next.id, title: task.next.title, startAt: task.next.startAt } : undefined,
  };
}

function noteCard(note: NoteRow, excerpt: boolean) {
  const content = note.content ?? "";
  const clipped = excerpt ? content.slice(0, 240) : content.slice(0, 20_000);
  return {
    id: note.id,
    listId: note.listId,
    title: note.title,
    pinned: note.pinned || undefined,
    updatedAt: note.updatedAt,
    content: clipped,
    truncated: clipped.length < content.length || undefined,
  };
}

async function lists(): Promise<ListRow[]> {
  return api<ListRow[]>("GET", "/api/lists");
}

async function resolveList(nameOrId: string, kind?: "task" | "note"): Promise<ListRow> {
  const rows = await lists();
  const needle = nameOrId.trim().toLowerCase();
  const matches = rows.filter((row) => {
    const name = row.name.toLowerCase();
    const withEmoji = `${row.emoji} ${row.name}`.trim().toLowerCase();
    const stuck = `${row.emoji}${row.name}`.toLowerCase();
    return row.id === nameOrId || name === needle || withEmoji === needle || stuck === needle;
  });
  const typed = kind ? matches.filter((row) => row.type === kind) : matches;
  if (typed.length === 1) return typed[0];
  const available = rows
    .filter((row) => !kind || row.type === kind)
    .map((row) => (row.emoji ? `${row.emoji} ${row.name}` : row.name))
    .join(", ");
  if (typed.length === 0) throw new Error(`No ${kind ?? ""} list named "${nameOrId}". Lists: ${available || "(none)"}`.replace("  ", " "));
  throw new Error(`List "${nameOrId}" matches more than one list. Lists: ${available}`);
}

async function tagIds(names: string[]): Promise<string[]> {
  const tags = await api<TagRow[]>("GET", "/api/tags");
  const ids: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    let tag = tags.find((item) => item.name.toLowerCase() === name.toLowerCase());
    if (!tag) {
      tag = await api<TagRow>("POST", "/api/tags", { name });
      tags.push(tag);
    }
    ids.push(tag.id);
  }
  return ids;
}

/** A date becomes all-day. A date-time keeps the clock. Invalid shapes return null. */
function normalizeStamp(value: string): { stamp: string; allDay: boolean } | null {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return { stamp: trimmed, allDay: true };
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return { stamp: trimmed, allDay: false };
  return null;
}

function applyStamp(body: Record<string, unknown>, key: "startAt" | "endAt", value: string | null, allDay: boolean | undefined) {
  if (value === null) {
    body[key] = null;
    return;
  }
  const parsed = normalizeStamp(value);
  if (!parsed) throw new Error(`${key} must be YYYY-MM-DD or YYYY-MM-DDTHH:mm`);
  body[key] = parsed.stamp;
  if (allDay === undefined && key === "startAt") body.allDay = parsed.allDay;
}

const listQuery = z.object({
  view: z.enum(VIEWS).optional().describe("Board to read. Defaults to all, or list/search/range when list, q, or from/to is set."),
  list: z.string().optional().describe("List name or id. Limits the result to that list."),
  q: z.string().optional().describe("Match title, notes, or tag names."),
  priority: z.enum(PRIORITIES).optional(),
  status: z.enum(["open", "completed", "all"]).optional().describe("Used with search. Defaults to open."),
  from: z.string().optional().describe("Range start, YYYY-MM-DD."),
  to: z.string().optional().describe("Range end, YYYY-MM-DD."),
  limit: z.number().int().min(1).max(100).optional().describe("Max tasks to return. Default 40."),
});

const taskWrite = {
  title: z.string().trim().min(1).describe("Task title."),
  notes: z.string().optional(),
  list: z.string().optional().describe("Task list name or id. Defaults to Inbox. Ignored for a subtask."),
  priority: z.enum(PRIORITIES).optional(),
  startAt: z.string().nullable().optional().describe("YYYY-MM-DD or YYYY-MM-DDTHH:mm. Null clears it."),
  endAt: z.string().nullable().optional().describe("YYYY-MM-DD or YYYY-MM-DDTHH:mm. Null clears it."),
  allDay: z.boolean().optional().describe("Defaults from the shape of startAt."),
  tags: z.array(z.string()).optional().describe("Tag names. Missing tags are created."),
  repeat: z.enum(REPEATS).nullable().optional().describe("Null clears the repeat. A repeat needs a date."),
  parentId: z.string().optional().describe("Parent task id. Creates a subtask."),
  remindOffsetMin: z.number().int().min(-525600).max(525600).optional().describe("Minutes relative to the start. Negative is after."),
};

async function overview() {
  const [counts, listRows, today, reminders, tags] = await Promise.all([
    api<Record<string, unknown>>("GET", "/api/counts"),
    lists(),
    api<{ tasks: TaskRow[]; completed: TaskRow[] }>("GET", "/api/tasks?view=today"),
    api<unknown[]>("GET", "/api/reminders"),
    api<TagRow[]>("GET", "/api/tags"),
  ]);
  return {
    now: formatDay(new Date()),
    counts,
    lists: listRows.map((row) => ({
      id: row.id,
      name: row.emoji ? `${row.emoji} ${row.name}` : row.name,
      type: row.type,
      inbox: row.inbox || undefined,
      count: row.count,
    })),
    tags: tags.map((tag) => tag.name),
    today: today.tasks.map(card),
    completedToday: today.completed.map(card),
    reminders,
  };
}

async function listTasks(input: z.infer<typeof listQuery>) {
  let view: (typeof VIEWS)[number] = input.view ?? "all";
  if (!input.view && input.q) view = "search";
  if (!input.view && !input.q && input.list) view = "list";
  if (!input.view && (input.from || input.to)) view = "range";
  const list = input.list ? await resolveList(input.list) : undefined;
  const params = new URLSearchParams({ view });
  if (list && (view === "list" || view === "search" || view === "range")) params.set("listId", list.id);
  if (input.q && (view === "search" || view === "range")) params.set("q", input.q);
  if (input.priority && (view === "search" || view === "range")) params.set("priority", input.priority);
  if (input.status && view === "search") params.set("status", input.status);
  if (input.from) params.set("from", input.from);
  if (input.to) params.set("to", input.to);
  const payload = await api<{ tasks: TaskRow[] }>("GET", `/api/tasks?${params}`);
  let tasks = payload.tasks;
  if (list && view !== "list" && view !== "search" && view !== "range") {
    tasks = tasks.filter((task) => task.listId === list.id);
  }
  if (input.q && view !== "search") {
    const needle = input.q.toLowerCase();
    tasks = tasks.filter((task) => `${task.title} ${task.notes} ${task.tags.map((tag) => tag.name).join(" ")}`.toLowerCase().includes(needle));
  }
  if (input.priority && view !== "search" && view !== "range") {
    tasks = tasks.filter((task) => task.priority === input.priority);
  }
  const limit = input.limit ?? 40;
  return { view, total: tasks.length, tasks: tasks.slice(0, limit).map(card) };
}

async function buildTaskBody(input: {
  title?: string;
  notes?: string;
  list?: string;
  priority?: (typeof PRIORITIES)[number];
  startAt?: string | null;
  endAt?: string | null;
  allDay?: boolean;
  tags?: string[];
  repeat?: (typeof REPEATS)[number] | null;
  parentId?: string;
  remindOffsetMin?: number;
}, creating: boolean): Promise<Record<string, unknown>> {
  const body: Record<string, unknown> = {};
  if (input.title !== undefined) body.title = input.title;
  if (input.notes !== undefined) body.notes = input.notes;
  if (input.priority !== undefined) body.priority = input.priority;
  if (input.list) body.listId = (await resolveList(input.list, "task")).id;
  if (creating && input.parentId) body.parentId = input.parentId;
  if (input.startAt !== undefined) applyStamp(body, "startAt", input.startAt, input.allDay);
  if (input.endAt !== undefined) applyStamp(body, "endAt", input.endAt, input.allDay);
  if (input.allDay !== undefined) body.allDay = input.allDay;
  if (input.repeat !== undefined) body.repeat = input.repeat;
  if (input.tags) body.tagIds = await tagIds(input.tags);
  if (input.remindOffsetMin !== undefined) body.reminders = [{ offsetMin: input.remindOffsetMin }];
  return body;
}

export function createTickdoneServer(): McpServer {
  const server = new McpServer(
    { name: "tickdone", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );

  server.registerResource(
    "overview",
    "tickdone://overview",
    { title: "TickDone overview", description: "Lists, today's tasks, and due reminders.", mimeType: "application/json" },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(await overview()) }],
    }),
  );

  server.registerTool(
    "overview",
    {
      title: "Overview",
      description: "Counts, lists, tags, today's open and completed tasks, and reminders that are due now.",
      annotations: readOnly,
    },
    async () => run(overview),
  );

  server.registerTool(
    "list_tasks",
    {
      title: "List tasks",
      description: "List tasks for a view: all, today, tomorrow, next7, inbox, list, completed, trash, search, or range.",
      inputSchema: listQuery,
      annotations: readOnly,
    },
    async (input) => run(() => listTasks(input)),
  );

  server.registerTool(
    "get_task",
    {
      title: "Get task",
      description: "Read one task, including notes, tags, reminders, and subtasks.",
      inputSchema: z.object({ id: z.string().describe("Task id.") }),
      annotations: readOnly,
    },
    async ({ id }) => run(() => api<TaskRow>("GET", `/api/tasks/${encodeURIComponent(id)}`).then(card)),
  );

  server.registerTool(
    "create_task",
    {
      title: "Create task",
      description: "Create a task or subtask. Returns the created task, including its id.",
      inputSchema: z.object(taskWrite),
      annotations: writes,
    },
    async (input) => run(async () => card(await api<TaskRow>("POST", "/api/tasks", await buildTaskBody(input, true)))),
  );

  server.registerTool(
    "update_task",
    {
      title: "Update task",
      description: "Change fields on an existing task. Omitted fields stay as they are. Null clears a date or the repeat.",
      inputSchema: z.object({ id: z.string().describe("Task id."), ...taskWrite, title: taskWrite.title.optional() }),
      annotations: writes,
    },
    async ({ id, ...input }) =>
      run(async () => {
        const body = await buildTaskBody(input, false);
        if (Object.keys(body).length === 0) throw new Error("No fields to update");
        return card(await api<TaskRow>("PATCH", `/api/tasks/${encodeURIComponent(id)}`, body));
      }),
  );

  server.registerTool(
    "complete_task",
    {
      title: "Complete task",
      description: "Mark a task complete or reopen it. Completing a repeating task creates the next occurrence.",
      inputSchema: z.object({
        id: z.string().describe("Task id."),
        completed: z.boolean().optional().describe("Defaults to true. Pass false to reopen."),
      }),
      annotations: writes,
    },
    async ({ id, completed }) =>
      run(() => api<TaskRow>("POST", `/api/tasks/${encodeURIComponent(id)}/complete`, { completed: completed !== false }).then(card)),
  );

  server.registerTool(
    "delete_task",
    {
      title: "Delete task",
      description: "Move a task and its subtasks to the trash.",
      inputSchema: z.object({ id: z.string().describe("Task id.") }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async ({ id }) => run(() => api<TaskRow>("DELETE", `/api/tasks/${encodeURIComponent(id)}`).then(card)),
  );

  server.registerTool(
    "restore_task",
    {
      title: "Restore task",
      description: "Restore a trashed task and its subtasks.",
      inputSchema: z.object({ id: z.string().describe("Task id.") }),
      annotations: writes,
    },
    async ({ id }) => run(() => api<TaskRow>("POST", `/api/tasks/${encodeURIComponent(id)}/restore`).then(card)),
  );

  server.registerTool(
    "create_list",
    {
      title: "Create list",
      description: "Create a task list or a note list.",
      inputSchema: z.object({
        name: z.string().trim().min(1),
        type: z.enum(["task", "note"]).optional().describe("Defaults to task."),
        emoji: z.string().optional(),
      }),
      annotations: writes,
    },
    async (input) => run(() => api("POST", "/api/lists", { name: input.name, type: input.type ?? "task", emoji: input.emoji })),
  );

  server.registerTool(
    "list_notes",
    {
      title: "List notes",
      description: "List notes on one note list, or search every note list when list is omitted.",
      inputSchema: z.object({
        list: z.string().optional().describe("Note list name or id. Omit to search all note lists."),
        q: z.string().optional().describe("Match title or content."),
      }),
      annotations: readOnly,
    },
    async ({ list, q }) =>
      run(async () => {
        const noteLists = list ? [await resolveList(list, "note")] : (await lists()).filter((row) => row.type === "note");
        const found: Record<string, unknown>[] = [];
        const needle = q?.toLowerCase();
        for (const row of noteLists) {
          const notes = await api<NoteRow[]>("GET", `/api/notes?listId=${encodeURIComponent(row.id)}`);
          for (const note of notes) {
            if (needle && !`${note.title} ${note.content}`.toLowerCase().includes(needle)) continue;
            found.push({ ...noteCard(note, true), list: row.emoji ? `${row.emoji} ${row.name}` : row.name });
            if (found.length >= 40) return { total: found.length, truncated: true, notes: found };
          }
        }
        return { total: found.length, notes: found };
      }),
  );

  server.registerTool(
    "create_note",
    {
      title: "Create note",
      description: "Create a note on a note list.",
      inputSchema: z.object({
        list: z.string().describe("Note list name or id."),
        title: z.string().optional(),
        content: z.string().optional(),
      }),
      annotations: writes,
    },
    async (input) =>
      run(async () => {
        const list = await resolveList(input.list, "note");
        return noteCard(await api<NoteRow>("POST", "/api/notes", { listId: list.id, title: input.title ?? "", content: input.content ?? "" }), false);
      }),
  );

  server.registerTool(
    "update_note",
    {
      title: "Update note",
      description: "Change a note's title or content.",
      inputSchema: z.object({
        id: z.string(),
        title: z.string().optional(),
        content: z.string().optional(),
      }),
      annotations: writes,
    },
    async ({ id, title, content }) =>
      run(async () => {
        const body: Record<string, string> = {};
        if (title !== undefined) body.title = title;
        if (content !== undefined) body.content = content;
        if (Object.keys(body).length === 0) throw new Error("No fields to update");
        return noteCard(await api<NoteRow>("PATCH", `/api/notes/${encodeURIComponent(id)}`, body), false);
      }),
  );

  server.registerPrompt(
    "briefing",
    {
      title: "Daily briefing",
      description: "Summarize today's TickDone tasks and suggest an order to do them.",
      argsSchema: z.object({
        focus: z.string().optional().describe("Optional focus, for example work or home."),
      }),
    },
    ({ focus }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Look at my TickDone tasks with the overview and list_tasks tools. Summarize what is due today, what is overdue, and what I already finished. Suggest a short order to do the open work.${focus ? ` Focus on: ${focus}.` : ""} Keep task ids out of the summary unless I ask to change something.`,
          },
        },
      ],
    }),
  );

  return server;
}

function startedAsCli(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

if (startedAsCli()) {
  void serveStdio(createTickdoneServer);
  console.error("tickdone MCP server on stdio");
}
