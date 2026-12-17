import { Hono } from "hono";
import { nowStamp } from "./dates.js";
import { db, id } from "./db.js";

/** Notes are plain text; Markdown stays readable in the editor and in preview. */
export type NoteRow = {
  id: string;
  listId: string;
  title: string;
  content: string;
  pinned: boolean;
  sort: number;
  createdAt: string;
  updatedAt: string;
};

type RawNote = {
  id: string;
  list_id: string;
  title: string;
  content: string;
  pinned: number;
  sort: number;
  created_at: string;
  updated_at: string;
};

const TITLE_LIMIT = 500;
const CONTENT_LIMIT = 500_000;

function toNote(row: RawNote): NoteRow {
  return {
    id: row.id,
    listId: row.list_id,
    title: row.title,
    content: row.content,
    pinned: row.pinned === 1,
    sort: row.sort,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function loadNotes(listId: string): NoteRow[] {
  const rows = db()
    .prepare(
      `SELECT id, list_id, title, content, pinned, sort, created_at, updated_at
       FROM notes WHERE list_id = ?
       ORDER BY pinned DESC, updated_at DESC, rowid DESC`,
    )
    .all(listId) as RawNote[];
  return rows.map(toNote);
}

export function loadNote(noteId: string): NoteRow | null {
  const row = db()
    .prepare(
      `SELECT id, list_id, title, content, pinned, sort, created_at, updated_at
       FROM notes WHERE id = ?`,
    )
    .get(noteId) as RawNote | undefined;
  return row ? toNote(row) : null;
}

/** Note counts per list, so the sidebar shows notes instead of tasks. */
export function noteCounts(): Map<string, number> {
  const rows = db().prepare("SELECT list_id, COUNT(*) AS n FROM notes GROUP BY list_id").all() as {
    list_id: string;
    n: number;
  }[];
  return new Map(rows.map((row) => [row.list_id, row.n]));
}

type ListKind = { id: string; type: string };

function readList(listId: unknown): ListKind | null {
  const row = db().prepare("SELECT id, type FROM lists WHERE id = ?").get(String(listId ?? "")) as
    | ListKind
    | undefined;
  return row ?? null;
}

/** Returns undefined for "not provided", null for "provided but invalid". */
function readText(value: unknown, limit: number): string | undefined | null {
  if (value === undefined) return undefined;
  if (value === null) return "";
  const text = String(value);
  return text.length > limit ? null : text;
}

export const noteRoutes = new Hono();

noteRoutes.get("/", (c) => {
  const list = readList(c.req.query("listId"));
  if (!list) return c.json({ error: "List not found" }, 404);
  if (list.type !== "note") return c.json({ error: "Not a note list" }, 400);
  return c.json(loadNotes(list.id));
});

noteRoutes.get("/:noteId", (c) => {
  const note = loadNote(c.req.param("noteId"));
  if (!note) return c.json({ error: "Note not found" }, 404);
  return c.json(note);
});

noteRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const list = readList(body?.listId);
  if (!list) return c.json({ error: "List not found" }, 404);
  if (list.type !== "note") return c.json({ error: "Not a note list" }, 400);
  const title = readText(body?.title, TITLE_LIMIT);
  const content = readText(body?.content, CONTENT_LIMIT);
  if (title === null || content === null) return c.json({ error: "Note is too long" }, 400);
  const noteId = id();
  const stamp = nowStamp();
  const sortRow = db().prepare("SELECT COALESCE(MAX(sort), 0) AS sort FROM notes WHERE list_id = ?").get(list.id) as {
    sort: number;
  };
  db()
    .prepare(
      `INSERT INTO notes (id, list_id, title, content, pinned, sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
    )
    .run(noteId, list.id, title ?? "", content ?? "", sortRow.sort + 1, stamp, stamp);
  return c.json(loadNote(noteId), 201);
});

noteRoutes.patch("/:noteId", async (c) => {
  const current = loadNote(c.req.param("noteId"));
  if (!current) return c.json({ error: "Note not found" }, 404);
  const body = await c.req.json().catch(() => null);
  const title = readText(body?.title, TITLE_LIMIT);
  const content = readText(body?.content, CONTENT_LIMIT);
  if (title === null || content === null) return c.json({ error: "Note is too long" }, 400);
  const pinned = body?.pinned === undefined ? current.pinned : Boolean(body.pinned);
  db()
    .prepare("UPDATE notes SET title = ?, content = ?, pinned = ?, updated_at = ? WHERE id = ?")
    .run(title ?? current.title, content ?? current.content, pinned ? 1 : 0, nowStamp(), current.id);
  return c.json(loadNote(current.id));
});

noteRoutes.delete("/:noteId", (c) => {
  const note = loadNote(c.req.param("noteId"));
  if (!note) return c.json({ error: "Note not found" }, 404);
  db().prepare("DELETE FROM notes WHERE id = ?").run(note.id);
  return c.json({ ok: true });
});
