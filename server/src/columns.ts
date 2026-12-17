import type { DatabaseSync } from "node:sqlite";

export type KanbanColumn = { id: string; name: string; sort: number };

const DEFAULT_NAMES = ["To do", "Doing", "Done"];

export function columnsFor(conn: DatabaseSync, listId: string): KanbanColumn[] {
  return conn
    .prepare("SELECT id, name, sort FROM kanban_columns WHERE list_id = ? ORDER BY sort, rowid")
    .all(listId) as KanbanColumn[];
}

export function firstColumnId(conn: DatabaseSync, listId: string): string | null {
  const row = conn
    .prepare("SELECT id FROM kanban_columns WHERE list_id = ? ORDER BY sort, rowid LIMIT 1")
    .get(listId) as { id: string } | undefined;
  return row?.id ?? null;
}

/** Every list (Inbox included) gets the three starter columns exactly once. */
export function ensureColumns(conn: DatabaseSync, listId: string): void {
  if (columnsFor(conn, listId).length > 0) return;
  const insert = conn.prepare("INSERT INTO kanban_columns (id, list_id, name, sort) VALUES (?, ?, ?, ?)");
  DEFAULT_NAMES.forEach((name, index) => insert.run(crypto.randomUUID(), listId, name, index));
}

export function seedColumns(conn: DatabaseSync): void {
  const lists = conn.prepare("SELECT id FROM lists").all() as { id: string }[];
  for (const list of lists) ensureColumns(conn, list.id);
}

/** Tasks created before custom columns existed land in their list's first column. */
export function backfillTaskColumns(conn: DatabaseSync): void {
  conn
    .prepare(
      `UPDATE tasks SET column_id = (
         SELECT c.id FROM kanban_columns c
         WHERE c.list_id = tasks.list_id
         ORDER BY c.sort, c.rowid LIMIT 1
       )
       WHERE column_id IS NULL AND parent_id IS NULL`,
    )
    .run();
}
