import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

type Json = Record<string, unknown>;

/**
 * Note lists: the list type is stored, notes are scoped to a note list, task
 * lists stay untouched, and deleting a list takes its notes with it.
 */
export async function noteSelfTest(): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tickdone-notes-"));
  process.env.TICKDONE_DB = path.join(dir, "test.db");

  const [{ app }, { db, resetDb }] = await Promise.all([import("./app.js"), import("./db.js")]);

  const request = async (method: string, url: string, body?: unknown) => {
    const res = await app.request(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: Json | null = null;
    try {
      json = JSON.parse(text) as Json;
    } catch {
      json = null;
    }
    return { status: res.status, json };
  };

  try {
    const taskList = await request("POST", "/api/lists", { name: "Work" });
    assert.equal(taskList.status, 201, "a list without a type is created");
    assert.equal(taskList.json?.type, "task", "the default list type is task");

    const noteList = await request("POST", "/api/lists", { name: "Ideas", type: "note" });
    assert.equal(noteList.status, 201, "a note list is created");
    assert.equal(noteList.json?.type, "note", "the note type round-trips");
    assert.equal(noteList.json?.emoji, "📝", "a note list gets a note icon");
    const noteListId = String(noteList.json?.id);
    const taskListId = String(taskList.json?.id);

    const listed = (await request("GET", "/api/lists")).json as unknown as Json[];
    assert.equal(listed.find((item) => item.id === noteListId)?.type, "note", "GET /api/lists exposes the type");
    assert.equal(listed.find((item) => item.id === noteListId)?.count, 0, "a new note list counts zero notes");

    const rejectedType = await request("POST", "/api/lists", { name: "Odd", type: "board" });
    assert.equal(rejectedType.json?.type, "task", "an unknown list type falls back to task");

    const badTask = await request("POST", "/api/tasks", { title: "nope", listId: noteListId });
    assert.equal(badTask.status, 400, "tasks cannot be created in a note list");

    const badNote = await request("POST", "/api/notes", { listId: taskListId, title: "nope" });
    assert.equal(badNote.status, 400, "notes cannot be created in a task list");

    const first = await request("POST", "/api/notes", { listId: noteListId, title: "First", content: "hello" });
    assert.equal(first.status, 201, "a note is created");
    const firstId = String(first.json?.id);
    assert.equal(first.json?.pinned, false, "a note starts unpinned");

    const second = await request("POST", "/api/notes", { listId: noteListId, title: "Second", content: "world" });
    assert.equal(second.status, 201, "a second note is created");

    const updated = await request("PATCH", `/api/notes/${firstId}`, { title: "First, edited", content: "body" });
    assert.equal(updated.status, 200, "a note is updated");
    assert.equal(updated.json?.title, "First, edited", "the title is stored");
    assert.equal(updated.json?.content, "body", "the content is stored");

    const pinned = await request("PATCH", `/api/notes/${firstId}`, { pinned: true });
    assert.equal(pinned.json?.pinned, true, "pinning round-trips");
    const notes = (await request("GET", `/api/notes?listId=${noteListId}`)).json as unknown as Json[];
    assert.equal(notes.length, 2, "both notes are listed");
    assert.equal(notes[0].id, firstId, "pinned notes sort first");

    const listWithNotes = (await request("GET", "/api/lists")).json as unknown as Json[];
    assert.equal(listWithNotes.find((item) => item.id === noteListId)?.count, 2, "the list counts its notes");

    const tooLong = await request("PATCH", `/api/notes/${firstId}`, { content: "x".repeat(500_001) });
    assert.equal(tooLong.status, 400, "oversized notes are rejected");

    assert.equal((await request("DELETE", `/api/notes/${firstId}`)).status, 200, "a note is deleted");
    assert.equal((await request("GET", `/api/notes/${firstId}`)).status, 404, "the deleted note is gone");

    assert.equal((await request("DELETE", `/api/lists/${noteListId}`)).status, 200, "the note list is deleted");
    const remaining = db().prepare("SELECT COUNT(*) AS n FROM notes WHERE list_id = ?").get(noteListId) as { n: number };
    assert.equal(remaining.n, 0, "deleting a note list removes its notes");
    assert.equal((await request("GET", `/api/notes?listId=${noteListId}`)).status, 404, "the deleted list has no notes endpoint");
  } finally {
    resetDb();
  }
}
