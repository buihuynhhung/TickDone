import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

type Json = Record<string, unknown>;

/**
 * Exercises the HTTP layer against a scratch database. Covers the two defects
 * that corrupted real data: unvalidated schedule stamps and duplicated repeat
 * occurrences. Safe to run against the live project because TICKDONE_DB is
 * pointed at a temp file before the first connection is opened.
 */
export async function taskSelfTest(): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tickdone-"));
  process.env.TICKDONE_DB = path.join(dir, "test.db");

  const [{ app }, { db, repairBadDates, resetDb }] = await Promise.all([import("./app.js"), import("./db.js")]);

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

  const create = (body: Json) => request("POST", "/api/tasks", body);
  const patch = (taskId: string, body: Json) => request("PATCH", `/api/tasks/${taskId}`, body);
  const complete = (taskId: string, completed = true) => request("POST", `/api/tasks/${taskId}/complete`, { completed });
  const found = async (word: string) => {
    const res = await request("GET", `/api/tasks?view=search&status=all&q=${encodeURIComponent(word)}`);
    assert.equal(res.status, 200, "search should answer");
    return ((res.json as { tasks: Json[] }).tasks ?? []).filter((task) => !task.parentId);
  };
  const pad = (value: number) => String(value).padStart(2, "0");
  const stampOf = (date: Date) =>
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const minutesAgo = (minutes: number) => stampOf(new Date(Date.now() - minutes * 60000));
  const dueFor = async (taskId: string) => {
    const res = await request("GET", "/api/reminders");
    assert.equal(res.status, 200, "reminders should answer");
    return (res.json as unknown as { id: string; taskId: string }[]).filter((item) => item.taskId === taskId);
  };

  try {
    // TD-01 — schedule stamps are validated instead of poisoning the store.
    const freeText = await create({ title: "bad", startAt: "not-a-date" });
    assert.equal(freeText.status, 400, "free-text startAt must be rejected");
    const rolledOver = await create({ title: "bad", startAt: "2026-02-30" });
    assert.equal(rolledOver.status, 400, "a date that only survives rollover must be rejected");
    const numeric = await create({ title: "bad", startAt: 12345 });
    assert.equal(numeric.status, 400, "a numeric startAt must be rejected");
    const badRemind = await create({ title: "bad", remindAt: "soon" });
    assert.equal(badRemind.status, 400, "a malformed remindAt must be rejected");

    const good = await create({ title: "good", startAt: "2026-11-05", endAt: "2026-11-05", allDay: true });
    assert.equal(good.status, 201, "a valid all-day task must be created");
    const goodId = String((good.json as Json).id);
    assert.equal((await found("good")).length, 1, "only the valid task exists");

    const patchNumber = await patch(goodId, { startAt: 12345 });
    assert.equal(patchNumber.status, 400, "PATCH with a number is a 400, not a crash");
    const patchRollover = await patch(goodId, { startAt: "2026-13-45" });
    assert.equal(patchRollover.status, 400, "PATCH with month 13 is rejected");

    const moved = await patch(goodId, { startAt: "2026-11-06T09:00", endAt: "2026-11-06T10:00", allDay: false });
    assert.equal(moved.status, 200, "PATCH with a valid stamp succeeds");
    assert.equal((moved.json as Json).startAt, "2026-11-06T09:00", "the stamp is stored as sent");

    const cleared = await patch(goodId, { startAt: null, endAt: null, allDay: false });
    assert.equal(cleared.status, 200, "clearing the schedule succeeds");
    assert.equal((cleared.json as Json).startAt, null, "startAt is cleared");

    // A row that predates the validation is repaired on the next pass.
    db().prepare("UPDATE tasks SET start_at = '2026-13-45' WHERE id = ?").run(goodId);
    assert.equal(repairBadDates(), 1, "exactly one broken row is repaired");
    assert.equal((await found("good"))[0].startAt, null, "the broken stamp is nulled");

    // TD-02 — completing a repeating task twice yields one successor.
    const seeded = await create({ title: "repeat", startAt: "2099-01-01", endAt: "2099-01-01", allDay: true, repeat: "daily" });
    assert.equal(seeded.status, 201, "a repeating task is created");
    const seedId = String((seeded.json as Json).id);

    const first = await complete(seedId);
    assert.equal(first.status, 200, "completing succeeds");
    const firstNext = (first.json as Json).next as Json | undefined;
    assert.ok(firstNext, "the first completion spawns the next occurrence");
    assert.equal(firstNext.startAt, "2099-01-02", "daily moves one day ahead");
    assert.equal((await found("repeat")).length, 2, "two occurrences after the first completion");

    await complete(seedId, false);
    const second = await complete(seedId);
    assert.equal((second.json as Json).next, undefined, "re-completing must not spawn again");
    assert.equal((await found("repeat")).length, 2, "still two occurrences");

    const flag = db().prepare("SELECT spawned_at FROM tasks WHERE id = ?").get(seedId) as { spawned_at: string | null };
    assert.ok(flag.spawned_at, "the occurrence records that it spawned");

    // A task without a repeat rule never spawns.
    const plain = await create({ title: "plain" });
    const plainDone = await complete(String((plain.json as Json).id));
    assert.equal((plainDone.json as Json).next, undefined, "a plain task does not spawn");

    // TD-07 — a completed task still belongs to its list, so the Completed
    // section must not be built from the open-task list.
    const inbox = ((await request("GET", "/api/lists")).json as unknown as { id: string; inbox: boolean }[]).find(
      (list) => list.inbox,
    )!.id;
    const finished = await create({ title: "finished", listId: inbox, startAt: minutesAgo(30), endAt: minutesAgo(20), allDay: false });
    const finishedId = String((finished.json as Json).id);
    await complete(finishedId);
    const listPage = await request("GET", `/api/tasks?view=list&listId=${inbox}`);
    const completedRows = (listPage.json as { completed: Json[] }).completed;
    assert.ok(
      completedRows.some((task) => task.id === finishedId),
      "a completed task appears in the list Completed section",
    );

    // TD-08 — a subtask match surfaces its parent instead of a second row.
    const parent = await create({ title: "dup parent" });
    const parentId = String((parent.json as Json).id);
    await create({ title: "dup child", parentId });
    const dupes = await found("dup");
    assert.equal(dupes.length, 1, "search returns the parent once");
    assert.equal((dupes[0].subtasks as Json[]).length, 1, "the subtask is nested, not a second row");
    assert.equal((await found("dup child")).length, 1, "a child-only match still surfaces its parent");

    // TD-10 — sort must be an integer, not silently coerced to NaN.
    assert.equal((await patch(goodId, { sort: "abc" })).status, 400, "sort rejects text");

    // TD-03 — the habit window is validated instead of blowing up or streaming
    // a year of logs.
    assert.equal((await request("GET", "/api/habits?days=abc")).status, 400, "non-numeric days is a 400");
    assert.equal((await request("GET", "/api/habits?days=100000")).status, 400, "huge days is a 400");
    assert.equal((await request("GET", "/api/habits?days=7")).status, 200, "a valid window answers");

    // TD-06 — only the dev origin may call the API cross-origin.
    const evil = await app.request("/api/tasks", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" },
    });
    assert.equal(evil.headers.get("access-control-allow-origin"), null, "an unknown origin gets no CORS grant");
    const local = await app.request("/api/tasks", {
      method: "OPTIONS",
      headers: { Origin: "http://127.0.0.1:5173", "Access-Control-Request-Method": "POST" },
    });
    assert.equal(local.headers.get("access-control-allow-origin"), "http://127.0.0.1:5173", "the dev origin is allowed");

    // Reminders — several per task, a due window, per-reminder acknowledgement.
    const remind = await create({
      title: "remind me",
      startAt: minutesAgo(5),
      endAt: minutesAgo(5),
      allDay: false,
      reminders: [{ offsetMin: 0 }, { offsetMin: -15 }],
    });
    const remindId = String((remind.json as Json).id);
    assert.equal(((remind.json as Json).reminders as Json[]).length, 2, "both reminders are stored");
    const firstDue = await dueFor(remindId);
    assert.equal(firstDue.length, 2, "both reminders are due");
    await request("POST", `/api/tasks/${remindId}/reminders/${firstDue[0].id}/ack`);
    const secondDue = await dueFor(remindId);
    assert.equal(secondDue.length, 1, "acknowledging one leaves the other due");
    await request("POST", `/api/tasks/${remindId}/reminders/${secondDue[0].id}/ack`);
    assert.equal((await dueFor(remindId)).length, 0, "acknowledging both clears the task");

    const noDate = await create({ title: "no date" });
    const noDateId = String((noDate.json as Json).id);
    assert.equal(
      (await request("POST", `/api/tasks/${noDateId}/reminders`, { offsetMin: 0 })).status,
      400,
      "an offset reminder needs a start date",
    );
    assert.equal(
      (await request("POST", `/api/tasks/${remindId}/reminders`, { offsetMin: 0 })).status,
      400,
      "the same reminder is not stored twice",
    );

    // A repeated task carries its reminder specs into the next occurrence.
    const repeating = await create({
      title: "repeat remind",
      startAt: minutesAgo(10),
      endAt: minutesAgo(10),
      allDay: false,
      repeat: "daily",
      reminders: [{ offsetMin: -30 }, { offsetMin: 0 }],
    });
    const repeatingId = String((repeating.json as Json).id);
    const doneRepeat = await complete(repeatingId);
    const nextOccurrence = (doneRepeat.json as Json).next as Json;
    const nextReminders = nextOccurrence.reminders as Json[];
    const firstReminders = (repeating.json as Json).reminders as Json[];
    assert.equal(nextReminders.length, 2, "the next occurrence keeps both reminders");
    assert.ok(nextReminders.every((item) => item.firedAt === null), "copies start unfired");
    assert.notEqual(nextReminders[0].id, firstReminders[0].id, "copies get fresh ids");
    assert.equal((await dueFor(repeatingId)).length, 0, "a completed occurrence stops reminding");

    // A reminder far past its time is recorded as missed, not fired at launch.
    const stale = await create({
      title: "stale reminder",
      startAt: minutesAgo(2 * 24 * 60),
      endAt: minutesAgo(2 * 24 * 60),
      allDay: false,
      reminders: [{ offsetMin: 0 }],
    });
    const staleId = String((stale.json as Json).id);
    assert.equal((await dueFor(staleId)).length, 0, "a two-day-old reminder does not fire");
    const staleTask = (await found("stale reminder"))[0];
    assert.ok(((staleTask.reminders as Json[])[0].missedAt as string | null), "it is marked missed instead");

    // List icons live in their own column but can be typed at the start of the
    // name; the API splits them so the sidebar never renders two icons.
    const rocket = await request("POST", "/api/lists", { name: "🚀 Launch" });
    assert.equal(rocket.status, 201, "a list with a leading emoji is created");
    assert.equal((rocket.json as Json).name, "Launch", "the emoji leaves the name");
    assert.equal((rocket.json as Json).emoji, "🚀", "the emoji becomes the icon");
    const rocketId = String((rocket.json as Json).id);
    const renamed = await request("PATCH", `/api/lists/${rocketId}`, { name: "🏡 Home" });
    assert.equal(renamed.status, 200, "the list can be renamed with another emoji");
    const listNow = ((await request("GET", "/api/lists")).json as unknown as { id: string; name: string; emoji: string }[]).find(
      (list) => list.id === rocketId,
    )!;
    assert.equal(listNow.name, "Home", "the new emoji leaves the name");
    assert.equal(listNow.emoji, "🏡", "the new emoji replaces the icon");
    assert.equal(
      (await request("POST", "/api/lists", { name: "🎯" })).status,
      400,
      "an emoji alone is not a list name",
    );

    // Custom Kanban columns: seeded defaults, rename, add, move, delete.
    const columnList = await request("GET", `/api/lists/${rocketId}/columns`);
    assert.equal(columnList.status, 200, "columns answer for a list");
    const defaults = columnList.json as unknown as { id: string; name: string }[];
    assert.deepEqual(defaults.map((column) => column.name), ["To do", "Doing", "Done"], "three starter columns");
    const inboxColumns = await request("GET", `/api/lists/${inbox}/columns`);
    const inboxColumnList = inboxColumns.json as unknown as { name: string }[];
    assert.equal(inboxColumnList.length, 3, "Inbox has its own columns");

    assert.equal(
      (await request("PATCH", `/api/lists/${rocketId}/columns/${defaults[0].id}`, { name: "Backlog" })).status,
      200,
      "a column can be renamed",
    );
    const addedColumn = await request("POST", `/api/lists/${rocketId}/columns`, { name: "Review" });
    assert.equal(addedColumn.status, 201, "a column can be added");
    const reviewId = String((addedColumn.json as Json).id);
    assert.equal(
      (await request("POST", `/api/lists/${rocketId}/columns`, { name: "review" })).status,
      400,
      "column names are unique per list",
    );

    const columnTask = await create({ title: "column task", listId: rocketId, columnId: reviewId });
    assert.equal(columnTask.status, 201, "a task can start in a chosen column");
    assert.equal((columnTask.json as Json).columnId, reviewId, "the chosen column is stored");
    const columnTaskId = String((columnTask.json as Json).id);
    const movedColumn = await patch(columnTaskId, { columnId: defaults[1].id });
    assert.equal(movedColumn.status, 200, "a task can move between columns");
    assert.equal((movedColumn.json as Json).columnId, defaults[1].id, "the new column is stored");
    assert.equal((await patch(columnTaskId, { columnId: "missing" })).status, 400, "an unknown column is rejected");

    await patch(columnTaskId, { columnId: reviewId });
    assert.equal(
      (await request("DELETE", `/api/lists/${rocketId}/columns/${reviewId}`)).status,
      200,
      "a column can be deleted",
    );
    const afterDelete = (await request("GET", `/api/tasks?view=search&status=all&q=column%20task`)).json as {
      tasks: Json[];
    };
    assert.equal(afterDelete.tasks[0].columnId, defaults[0].id, "tasks move to the first remaining column");

    // Restoring a parent brings back only the subtasks trashed with it, even when
    // a subtask was trashed on its own within the same minute.
    const trashParent = (await create({ title: "trash parent" })).json as Json;
    const keptSub = (await create({ title: "trash kept sub", parentId: trashParent.id })).json as Json;
    const loneSub = (await create({ title: "trash lone sub", parentId: trashParent.id })).json as Json;
    await request("DELETE", `/api/tasks/${loneSub.id}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await request("DELETE", `/api/tasks/${trashParent.id}`);
    assert.equal((await request("POST", `/api/tasks/${trashParent.id}/restore`)).status, 200, "a parent can be restored");
    const subState = (taskId: unknown) =>
      (db().prepare("SELECT deleted_at FROM tasks WHERE id = ?").get(String(taskId)) as { deleted_at: string | null })
        .deleted_at;
    assert.equal(subState(keptSub.id), null, "a subtask trashed with its parent comes back");
    assert.notEqual(subState(loneSub.id), null, "a subtask trashed on its own stays in the trash");

    // A second stop must not overwrite a closed focus session, even when both
    // stops arrive together.
    const session = (await request("POST", "/api/focus-sessions", { mode: "stopwatch" })).json as Json;
    const stops = await Promise.all([
      request("POST", `/api/focus-sessions/${session.id}/stop`, { durationSec: 600 }),
      request("POST", `/api/focus-sessions/${session.id}/stop`, { durationSec: 5 }),
    ]);
    const banked = db().prepare("SELECT duration_sec FROM focus_sessions WHERE id = ?").get(String(session.id)) as {
      duration_sec: number;
    };
    assert.equal(stops[0].status, 200);
    assert.equal(stops[1].json?.durationSec, banked.duration_sec, "both stops report the banked duration");
    assert.equal(banked.duration_sec, 600, "the first stop's duration is kept");
    const later = await request("POST", `/api/focus-sessions/${session.id}/stop`, { durationSec: 1 });
    assert.equal(later.json?.durationSec, 600, "a later stop changes nothing");

    // The listing endpoints still answer after all of the above.
    for (const view of ["today", "all", "completed", "trash"]) {
      const res = await request("GET", `/api/tasks?view=${view}`);
      assert.equal(res.status, 200, `view=${view} should answer`);
    }
    assert.equal((await request("GET", "/api/counts")).status, 200, "counts should answer");
    assert.equal((await request("GET", "/api/reminders")).status, 200, "reminders should answer");
  } finally {
    resetDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
